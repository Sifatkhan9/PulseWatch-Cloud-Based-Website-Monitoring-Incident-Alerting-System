process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_notifications_test';
process.env.AUTH_RATE_LIMIT_MAX = '500';
process.env.INCIDENT_FAILURE_THRESHOLD = '2';
process.env.INCIDENT_RECOVERY_THRESHOLD = '2';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

const { env } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { User } = await import('../src/modules/auth/models/user.model.js');
const { RefreshSession } = await import('../src/modules/auth/models/refreshSession.model.js');
const { Website } = await import('../src/modules/websites/website.model.js');
const { MonitoringCheck } = await import('../src/modules/monitoring/monitoring.model.js');
const { Incident } = await import('../src/modules/incidents/incident.model.js');
const { IncidentEvent } = await import('../src/modules/incidents/incident-event.model.js');
const { Notification, NOTIFICATION_STATUSES, NOTIFICATION_TYPES } = await import(
  '../src/modules/notifications/notification.model.js'
);
const { NotificationPreference } = await import(
  '../src/modules/notifications/notification-preference.model.js'
);
const {
  createIncidentNotificationIntent,
  createTestEmailNotification,
  dispatchPendingNotifications,
} = await import('../src/modules/notifications/notification.service.js');
const { renderNotificationEmail } = await import(
  '../src/modules/notifications/templates/email-templates.js'
);
const { closeNotificationQueue } = await import(
  '../src/modules/notifications/queue/notification.queue.js'
);
const { performHealthCheck } = await import(
  '../src/modules/monitoring/services/health-check.service.js'
);

const app = createApp();
const STRONG_PASSWORD = 'PulseWatch!2026';
const PUBLIC_DNS_STUB = async () => [{ address: '93.184.216.34', family: 4 }];

async function registerUser(name, email) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email, password: STRONG_PASSWORD })
    .expect(201);
  return {
    token: res.body.data.accessToken,
    user: res.body.data.user,
  };
}

async function createSite(userId, name = 'Payments API') {
  const url = `https://notif-${Math.random().toString(36).slice(2)}.example.com`;
  return Website.create({
    userId,
    name,
    url,
    normalizedUrl: url.toLowerCase(),
    monitoringInterval: 60,
    timeout: 5000,
    isActive: true,
    monitoringEnabled: true,
    currentStatus: 'UNKNOWN',
    checkType: 'HTTP',
    expectedStatusCodes: [200],
  });
}

function runCheck(site, { statusCode = 200, checkedAt } = {}) {
  return performHealthCheck(site, {
    checkedAt,
    dnsLookup: PUBLIC_DNS_STUB,
    requestExecutor: async () => ({ statusCode, headers: {} }),
  });
}

describe('PulseWatch Phase 7 - Email Notifications, Outbox & Preferences', () => {
  let userA;
  let userB;

  before(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      Incident.syncIndexes(),
      IncidentEvent.syncIndexes(),
      Notification.syncIndexes(),
      NotificationPreference.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
      IncidentEvent.deleteMany({}),
      Notification.deleteMany({}),
      NotificationPreference.deleteMany({}),
    ]);

    userA = await registerUser('Alice Alerts', 'alice.alerts@example.com');
    userB = await registerUser('Bob Other', 'bob.alerts@example.com');
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
      IncidentEvent.deleteMany({}),
      Notification.deleteMany({}),
      NotificationPreference.deleteMany({}),
    ]);
    await closeNotificationQueue();
    await mongoose.disconnect();
  });

  it('creates PENDING intents on incident open & resolve, deduplicates events, and survives Redis outage via outbox', async () => {
    const site = await createSite(userA.user.id, 'Auth Gateway');
    const base = Date.now();

    // 2 consecutive DOWN checks -> opens incident + creates INCIDENT_OPENED notification intent
    await runCheck(site, { statusCode: 500, checkedAt: new Date(base) });
    await runCheck(site, { statusCode: 500, checkedAt: new Date(base + 5_000) });

    const openedNotifs = await Notification.find({
      userId: userA.user.id,
      type: NOTIFICATION_TYPES.INCIDENT_OPENED,
    });
    assert.equal(openedNotifs.length, 1);
    assert.equal(openedNotifs[0].status, NOTIFICATION_STATUSES.PENDING);

    // Re-evaluating the same IncidentEvent must NOT create a duplicate notification
    const incident = await Incident.findOne({ websiteId: site._id });
    const openedEvent = await IncidentEvent.findOne({
      incidentId: incident._id,
      eventType: 'INCIDENT_OPENED',
    });
    const dupRes = await createIncidentNotificationIntent({
      userId: userA.user.id,
      website: site,
      incident,
      incidentEvent: openedEvent,
      type: NOTIFICATION_TYPES.INCIDENT_OPENED,
    });
    assert.equal(dupRes.created, false);
    assert.equal(dupRes.reason, 'duplicate_event');

    // 2 consecutive UP checks -> resolves incident + creates INCIDENT_RESOLVED notification intent
    await runCheck(site, { statusCode: 200, checkedAt: new Date(base + 20_000) });
    await runCheck(site, { statusCode: 200, checkedAt: new Date(base + 30_000) });

    const allNotifs = await Notification.find({ userId: userA.user.id });
    assert.equal(allNotifs.length, 2);

    // Simulated Redis outage during outbox dispatch -> intents stay PENDING (never lost!)
    const brokenQueue = {
      async add() {
        throw new Error('Redis unavailable');
      },
    };
    const failedDispatch = await dispatchPendingNotifications({ queue: brokenQueue });
    assert.equal(failedDispatch.publishedCount, 0);
    assert.equal(
      await Notification.countDocuments({ status: NOTIFICATION_STATUSES.PENDING }),
      2
    );

    // Once Redis recovers, outbox publishes both and marks them QUEUED
    const queuedJobs = [];
    const healthyQueue = {
      async add(name, data, opts) {
        queuedJobs.push({ name, data, opts });
      },
    };
    const recoveredDispatch = await dispatchPendingNotifications({ queue: healthyQueue });
    assert.equal(recoveredDispatch.publishedCount, 2);
    assert.equal(queuedJobs.length, 2);
    assert.equal(
      await Notification.countDocuments({ status: NOTIFICATION_STATUSES.QUEUED }),
      2
    );
  });

  it('respects user notification preferences and enforces strict API ownership', async () => {
    // Disable incidentOpenedEmail for User A
    const prefUpdate = await request(app)
      .patch('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ incidentOpenedEmail: false })
      .expect(200);
    assert.equal(prefUpdate.body.data.preferences.incidentOpenedEmail, false);
    assert.equal(prefUpdate.body.data.preferences.incidentResolvedEmail, true);

    const site = await createSite(userA.user.id, 'Prefs Site');
    const base = Date.now();
    await runCheck(site, { statusCode: 500, checkedAt: new Date(base) });
    await runCheck(site, { statusCode: 500, checkedAt: new Date(base + 5_000) });
    await runCheck(site, { statusCode: 200, checkedAt: new Date(base + 15_000) });
    await runCheck(site, { statusCode: 200, checkedAt: new Date(base + 25_000) });

    // Only INCIDENT_RESOLVED was created because INCIDENT_OPENED was disabled
    const listA = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(listA.body.data.items.length, 1);
    assert.equal(listA.body.data.items[0].type, NOTIFICATION_TYPES.INCIDENT_RESOLVED);

    const notifId = listA.body.data.items[0].id;

    // User B cannot view User A's notification or alter User A's preferences
    const listB = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${userB.token}`)
      .expect(200);
    assert.equal(listB.body.data.items.length, 0);

    await request(app)
      .get(`/api/v1/notifications/${notifId}`)
      .set('Authorization', `Bearer ${userB.token}`)
      .expect(404);

    // User B's own preferences remain independent defaults
    const prefB = await request(app)
      .get('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${userB.token}`)
      .expect(200);
    assert.equal(prefB.body.data.preferences.incidentOpenedEmail, true);
  });

  it('escapes untrusted HTML in templates and queues test-email when provider is configured', async () => {
    const rendered = renderNotificationEmail({
      type: NOTIFICATION_TYPES.INCIDENT_OPENED,
      frontendUrl: 'https://app.pulsewatch.io',
      payload: {
        incidentId: 'inc123',
        websiteName: '<script>alert("xss")</script>',
        websiteUrl: 'https://evil.example.com/?a=1&b=<b>2</b>',
        incidentTitle: '<b>Down</b>',
        failureReason: '<img src=x onerror=alert(1)>',
        severity: 'CRITICAL',
        startedAt: '2026-12-06T12:00:00.000Z',
      },
    });

    assert.doesNotMatch(rendered.html, /<script>/i);
    assert.doesNotMatch(rendered.html, /<img /i);
    assert.match(rendered.html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);
    assert.match(rendered.html, /https:\/\/app\.pulsewatch\.io\/incidents\/inc123/);
    assert.ok(rendered.text.includes('https://app.pulsewatch.io/incidents/inc123'));

    // Test email with mocked provider config & queue succeeds
    const queued = [];
    const testResult = await createTestEmailNotification(userA.user, {
      config: { provider: 'resend', resendApiKey: 're_test_valid_key_12345' },
      queue: {
        async add(name, data, opts) {
          queued.push({ name, data, opts });
        },
      },
    });
    assert.equal(testResult.notification.type, NOTIFICATION_TYPES.TEST_EMAIL);
    assert.equal(testResult.notification.status, NOTIFICATION_STATUSES.QUEUED);
    assert.equal(queued.length, 1);
  });
});
