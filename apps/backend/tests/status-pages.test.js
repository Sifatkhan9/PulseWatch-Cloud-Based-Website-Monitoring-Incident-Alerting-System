process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_status_pages_test';
process.env.AUTH_RATE_LIMIT_MAX = '500';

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
const { StatusPage } = await import('../src/modules/status-pages/status-page.model.js');
const { Maintenance } = await import('../src/modules/status-pages/maintenance.model.js');
const { verifyStatusPageCustomDomain } = await import(
  '../src/modules/status-pages/status-page.service.js'
);
const {
  computeOverallPublicStatus,
  computePublicServiceStatus,
  PUBLIC_STATUSES,
} = await import('../src/modules/status-pages/public-status.service.js');

const app = createApp();
const STRONG_PASSWORD = 'PulseWatch!2026';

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

async function createSite(userId, overrides = {}) {
  const url = overrides.url || `https://sp-${Math.random().toString(36).slice(2)}.example.com`;
  return Website.create({
    userId,
    name: overrides.name || 'Core Service',
    url,
    normalizedUrl: url.toLowerCase(),
    monitoringInterval: overrides.monitoringInterval || 60,
    timeout: 5000,
    isActive: overrides.isActive !== undefined ? overrides.isActive : true,
    monitoringEnabled: true,
    currentStatus: overrides.currentStatus || 'UP',
    lastCheckedAt: overrides.lastCheckedAt !== undefined ? overrides.lastCheckedAt : new Date(),
    lastResponseTime: 120,
    checkType: 'HTTP',
    expectedStatusCodes: [200],
  });
}

describe('PulseWatch Phase 9 - Public Status Pages & Custom Domains', () => {
  let userA;
  let userB;

  before(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([StatusPage.syncIndexes(), Maintenance.syncIndexes()]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
      IncidentEvent.deleteMany({}),
      StatusPage.deleteMany({}),
      Maintenance.deleteMany({}),
    ]);

    userA = await registerUser('Alice Status', 'alice.sp@example.com');
    userB = await registerUser('Bob Other', 'bob.sp@example.com');
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
      IncidentEvent.deleteMany({}),
      StatusPage.deleteMany({}),
      Maintenance.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it('computes freshness-aware public service status and overall status accurately', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const freshCheck = new Date('2026-12-06T11:59:30.000Z');
    const staleCheck = new Date('2026-12-06T11:40:00.000Z'); // 20 min old (> 5 min cap)

    assert.equal(
      computePublicServiceStatus({
        website: { isActive: true, currentStatus: 'UP', monitoringInterval: 60, lastCheckedAt: freshCheck },
        now,
      }),
      PUBLIC_STATUSES.OPERATIONAL
    );

    assert.equal(
      computePublicServiceStatus({
        website: { isActive: true, currentStatus: 'UP', monitoringInterval: 60, lastCheckedAt: staleCheck },
        now,
      }),
      PUBLIC_STATUSES.UNKNOWN,
      'Stale monitoring data must return UNKNOWN, never OPERATIONAL'
    );

    assert.equal(
      computePublicServiceStatus({
        website: { isActive: true, currentStatus: 'UP', monitoringInterval: 60, lastCheckedAt: freshCheck },
        inProgressMaintenance: true,
        now,
      }),
      PUBLIC_STATUSES.UNDER_MAINTENANCE
    );

    assert.equal(
      computeOverallPublicStatus([PUBLIC_STATUSES.OPERATIONAL, PUBLIC_STATUSES.MAJOR_OUTAGE]),
      PUBLIC_STATUSES.PARTIAL_OUTAGE
    );
    assert.equal(
      computeOverallPublicStatus([PUBLIC_STATUSES.MAJOR_OUTAGE, PUBLIC_STATUSES.MAJOR_OUTAGE]),
      PUBLIC_STATUSES.MAJOR_OUTAGE
    );
    assert.equal(
      computeOverallPublicStatus([PUBLIC_STATUSES.UNKNOWN]),
      PUBLIC_STATUSES.UNKNOWN
    );
  });

  it('supports creation, unique/duplicate slugs, owned website association, publishing, public sanitization, incidents & maintenance', async () => {
    const siteA1 = await createSite(userA.user.id, {
      name: 'Secret Internal Name 1',
      url: 'https://private-internal-1.example.com/secret',
      currentStatus: 'UP',
    });
    const siteA2 = await createSite(userA.user.id, {
      name: 'API Gateway',
      url: 'https://private-internal-2.example.com/secret',
      currentStatus: 'DOWN',
    });
    const siteB = await createSite(userB.user.id, { name: 'Bob Site' });

    // Create status page
    const created = await request(app)
      .post('/api/v1/status-pages')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Acme Cloud', slug: 'acme-cloud', description: 'Live Acme status' })
      .expect(201);
    const pageId = created.body.data.statusPage.id;

    // Duplicate slug rejected -> 409
    await request(app)
      .post('/api/v1/status-pages')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ name: 'Acme Copy', slug: 'acme-cloud' })
      .expect(409);

    // Cross-user website association rejected -> 404
    await request(app)
      .post(`/api/v1/status-pages/${pageId}/websites`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ websiteId: siteB._id.toString() })
      .expect(404);

    // Cross-user page edit rejected -> 404
    await request(app)
      .patch(`/api/v1/status-pages/${pageId}`)
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ name: 'Hijacked' })
      .expect(404);

    // Add 2 owned websites & reject duplicate association -> 409
    await request(app)
      .post(`/api/v1/status-pages/${pageId}/websites`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ websiteId: siteA1._id.toString(), displayName: 'Public Web App' })
      .expect(200);

    await request(app)
      .post(`/api/v1/status-pages/${pageId}/websites`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ websiteId: siteA1._id.toString(), displayName: 'Duplicate' })
      .expect(409);

    await request(app)
      .post(`/api/v1/status-pages/${pageId}/websites`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ websiteId: siteA2._id.toString(), displayName: 'Public API' })
      .expect(200);

    // Unpublished page is NOT publicly accessible -> 404
    await request(app).get('/api/v1/public/status/acme-cloud').expect(404);

    // Seed an OPEN incident with sensitive internal failureMessage + a RESOLVED incident
    await Incident.create({
      websiteId: siteA2._id,
      userId: userA.user.id,
      title: 'Internal DB timeout',
      description: 'Internal stack detail',
      status: 'OPEN',
      severity: 'CRITICAL',
      startedAt: new Date(Date.now() - 120_000),
      lastFailureAt: new Date(),
      failureMessage: 'INTERNAL_SECRET_DIAGNOSTIC_STRING',
    });

    await Incident.create({
      websiteId: siteA1._id,
      userId: userA.user.id,
      title: 'Past resolved',
      description: 'Resolved',
      status: 'RESOLVED',
      severity: 'MEDIUM',
      startedAt: new Date(Date.now() - 600_000),
      lastFailureAt: new Date(Date.now() - 500_000),
      resolvedAt: new Date(Date.now() - 400_000),
      durationSeconds: 200,
    });

    // Schedule maintenance
    await request(app)
      .post(`/api/v1/status-pages/${pageId}/maintenances`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        title: 'Database Upgrade',
        description: 'Planned maintenance window',
        scheduledStartAt: new Date(Date.now() + 3600_000).toISOString(),
        scheduledEndAt: new Date(Date.now() + 7200_000).toISOString(),
        status: 'SCHEDULED',
      })
      .expect(201);

    // Publish status page
    await request(app)
      .patch(`/api/v1/status-pages/${pageId}/publish`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);

    // Public unauthenticated access succeeds
    const pubRes = await request(app).get('/api/v1/public/status/acme-cloud').expect(200);
    const bodyText = JSON.stringify(pubRes.body);

    // Verify private fields are NEVER exposed publicly
    assert.equal(pubRes.body.data.page.userId, undefined);
    assert.ok(!bodyText.includes('alice.sp@example.com'));
    assert.ok(!bodyText.includes('private-internal-1.example.com'));
    assert.ok(!bodyText.includes('INTERNAL_SECRET_DIAGNOSTIC_STRING'));

    assert.equal(pubRes.body.data.overallStatus, PUBLIC_STATUSES.PARTIAL_OUTAGE);
    assert.equal(pubRes.body.data.services.length, 2);
    assert.equal(pubRes.body.data.activeIncidents.length, 1);
    assert.equal(pubRes.body.data.resolvedIncidents.length, 1);
    assert.equal(pubRes.body.data.maintenances.length, 1);

    // Public incidents & uptime endpoints work without auth
    await request(app).get('/api/v1/public/status/acme-cloud/incidents').expect(200);
    await request(app).get('/api/v1/public/status/acme-cloud/uptime').expect(200);

    // Unpublishing hides the page immediately
    await request(app)
      .patch(`/api/v1/status-pages/${pageId}/unpublish`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    await request(app).get('/api/v1/public/status/acme-cloud').expect(404);
  });

  it('verifies custom domains via DNS TXT challenge, blocks duplicates, and rejects unverified/invalid Host headers', async () => {
    const created = await request(app)
      .post('/api/v1/status-pages')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Domain Status', slug: 'domain-status', customDomain: 'status.acme.io' })
      .expect(201);

    const page = created.body.data.statusPage;
    assert.equal(page.customDomain, 'status.acme.io');
    assert.equal(page.customDomainVerified, false);
    assert.ok(page.dnsVerification.recordValue.startsWith('pulsewatch-verify='));

    // Duplicate domain rejected across users -> 409
    await request(app)
      .post('/api/v1/status-pages')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ name: 'Steal Domain', slug: 'steal-domain', customDomain: 'status.acme.io' })
      .expect(409);

    // Publish page, but domain is still unverified -> by-host rejects with 404
    await request(app)
      .patch(`/api/v1/status-pages/${page.id}/publish`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);

    await request(app)
      .get('/api/v1/public/status/by-host')
      .set('Host', 'status.acme.io')
      .expect(404);

    // Invalid Host header -> 400
    await request(app)
      .get('/api/v1/public/status/by-host')
      .set('Host', 'localhost:5000')
      .expect(400);

    // Mismatched DNS TXT fails verification -> 422
    await assert.rejects(
      () =>
        verifyStatusPageCustomDomain(userA.user.id, page.id, {
          dnsResolveTxt: async () => [['wrong-token']],
        }),
      /does not match/i
    );

    // Matching DNS TXT succeeds and enables verified by-host resolution
    const verified = await verifyStatusPageCustomDomain(userA.user.id, page.id, {
      dnsResolveTxt: async () => [[page.dnsVerification.recordValue]],
    });
    assert.equal(verified.customDomainVerified, true);

    const byHostRes = await request(app)
      .get('/api/v1/public/status/by-host')
      .set('Host', 'status.acme.io')
      .expect(200);
    assert.equal(byHostRes.body.data.page.slug, 'domain-status');
  });
});
