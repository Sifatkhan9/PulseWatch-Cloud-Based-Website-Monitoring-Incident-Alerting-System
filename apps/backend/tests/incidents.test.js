process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_incidents_test';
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

async function createSite(userId, overrides = {}) {
  const url = overrides.url || `https://inc-${Math.random().toString(36).slice(2)}.example.com`;
  return Website.create({
    userId,
    name: overrides.name || 'Checkout API',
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

function runCheck(site, { statusCode = 200, checkedAt, jobId } = {}) {
  return performHealthCheck(site, {
    checkedAt,
    jobId,
    dnsLookup: PUBLIC_DNS_STUB,
    requestExecutor: async () => ({ statusCode, headers: {} }),
  });
}

describe('PulseWatch Phase 6 - Incident Management System', () => {
  let userA;
  let userB;

  before(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([Incident.syncIndexes(), IncidentEvent.syncIndexes()]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
      IncidentEvent.deleteMany({}),
    ]);

    userA = await registerUser('Alice SRE', 'alice.inc@example.com');
    userB = await registerUser('Bob Other', 'bob.inc@example.com');
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
      IncidentEvent.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it('enforces consecutive failure (2) and recovery (2) thresholds, updates existing incident, computes duration, and records timeline', async () => {
    const site = await createSite(userA.user.id, { name: 'Billing API' });
    const base = Date.now();

    // 1st DOWN -> threshold not met (no incident opened)
    const d1 = await runCheck(site, { statusCode: 500, checkedAt: new Date(base) });
    assert.equal(d1.incidentAction, 'threshold_not_met');
    assert.equal(await Incident.countDocuments({ websiteId: site._id }), 0);

    // 2nd consecutive DOWN -> opens 1 incident
    const d2 = await runCheck(site, { statusCode: 500, checkedAt: new Date(base + 10_000) });
    assert.equal(d2.incidentAction, 'opened');
    const openIncidentsAfter2 = await Incident.find({ websiteId: site._id, status: 'OPEN' });
    assert.equal(openIncidentsAfter2.length, 1);
    assert.equal(openIncidentsAfter2[0].initialStatusCode, 500);
    assert.equal(openIncidentsAfter2[0].totalFailedChecks, 2);

    // 3rd consecutive DOWN -> updates existing OPEN incident (no duplicate!)
    const d3 = await runCheck(site, { statusCode: 503, checkedAt: new Date(base + 20_000) });
    assert.equal(d3.incidentAction, 'updated');
    assert.equal(await Incident.countDocuments({ websiteId: site._id }), 1);
    const updatedInc = await Incident.findById(openIncidentsAfter2[0]._id);
    assert.equal(updatedInc.totalFailedChecks, 3);

    // 1st UP -> recovery pending (incident remains OPEN)
    const u1 = await runCheck(site, { statusCode: 200, checkedAt: new Date(base + 50_000) });
    assert.equal(u1.incidentAction, 'recovery_pending');
    const stillOpen = await Incident.findById(openIncidentsAfter2[0]._id);
    assert.equal(stillOpen.status, 'OPEN');

    // 2nd consecutive UP -> resolves incident with accurate duration (70s - 10s = 60s)
    const u2 = await runCheck(site, { statusCode: 200, checkedAt: new Date(base + 70_000) });
    assert.equal(u2.incidentAction, 'resolved');

    const resolved = await Incident.findById(openIncidentsAfter2[0]._id);
    assert.equal(resolved.status, 'RESOLVED');
    assert.equal(resolved.durationSeconds, 60);
    assert.equal(resolved.recoveryStatusCode, 200);
    assert.ok(resolved.recoveryResponseTime >= 0);

    // Verify chronological timeline events
    const events = await IncidentEvent.find({ incidentId: resolved._id }).sort({ createdAt: 1 });
    assert.deepEqual(
      events.map((e) => e.eventType),
      ['INCIDENT_OPENED', 'FAILURE_CONTINUED', 'RECOVERY_DETECTED', 'INCIDENT_RESOLVED']
    );
  });

  it('guards against out-of-order checks, duplicate jobIds, paused websites, deleted websites, and concurrent workers', async () => {
    const site = await createSite(userA.user.id, { name: 'Resilient API' });
    const base = Date.now();

    // Open an incident with 2 consecutive DOWN checks
    await runCheck(site, { statusCode: 500, checkedAt: new Date(base), jobId: 'job_d1' });
    await runCheck(site, { statusCode: 500, checkedAt: new Date(base + 5_000), jobId: 'job_d2' });

    // Duplicate jobId replay -> ignored idempotently, counters & events unchanged
    const replay = await runCheck(site, {
      statusCode: 500,
      checkedAt: new Date(base + 5_000),
      jobId: 'job_d2',
    });
    assert.equal(replay.duplicate, true);
    const incAfterReplay = await Incident.findOne({ websiteId: site._id });
    assert.equal(incAfterReplay.totalFailedChecks, 2);

    // Out-of-order UP check with older timestamp -> does NOT resolve incident
    await runCheck(site, { statusCode: 200, checkedAt: new Date(base + 2_000) });
    const incAfterStaleUp = await Incident.findOne({ websiteId: site._id });
    assert.equal(incAfterStaleUp.status, 'OPEN');

    // Pausing the website must NOT falsely resolve the OPEN incident
    await request(app)
      .patch(`/api/v1/websites/${site._id}/pause`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);

    const incAfterPause = await Incident.findOne({ websiteId: site._id });
    assert.equal(incAfterPause.status, 'OPEN');

    // Deleted website with stale document does not create a new incident
    const deletedSite = await createSite(userA.user.id, { name: 'Soon Deleted' });
    await Website.deleteOne({ _id: deletedSite._id });
    await runCheck(deletedSite, { statusCode: 500, checkedAt: new Date(base + 10_000) });
    assert.equal(await Incident.countDocuments({ websiteId: deletedSite._id }), 0);

    // Concurrent workers hitting threshold simultaneously cannot create duplicate OPEN incidents
    const raceSite = await createSite(userA.user.id, { name: 'Race Site' });
    await Website.updateOne({ _id: raceSite._id }, { $set: { consecutiveFailures: 1 } });

    await Promise.all([
      runCheck(raceSite, { statusCode: 500, checkedAt: new Date(base + 20_000) }),
      runCheck(raceSite, { statusCode: 500, checkedAt: new Date(base + 20_001) }),
      runCheck(raceSite, { statusCode: 500, checkedAt: new Date(base + 20_002) }),
    ]);

    const openRaceCount = await Incident.countDocuments({
      websiteId: raceSite._id,
      status: 'OPEN',
    });
    assert.equal(openRaceCount, 1, 'At most one OPEN incident may exist per website');
  });

  it('enforces ownership, pagination, filtering, details timeline, and accurate stats on incident APIs', async () => {
    const site1 = await createSite(userA.user.id, { name: 'API One' });
    const site2 = await createSite(userA.user.id, { name: 'API Two' });
    const base = Date.now();

    // Site 1: OPEN incident (HTTP 500 -> HIGH)
    await runCheck(site1, { statusCode: 500, checkedAt: new Date(base) });
    await runCheck(site1, { statusCode: 500, checkedAt: new Date(base + 5_000) });

    // Site 2: OPEN then RESOLVED incident (HTTP 404 -> MEDIUM)
    await runCheck(site2, { statusCode: 404, checkedAt: new Date(base + 10_000) });
    await runCheck(site2, { statusCode: 404, checkedAt: new Date(base + 15_000) });
    await runCheck(site2, { statusCode: 200, checkedAt: new Date(base + 30_000) });
    await runCheck(site2, { statusCode: 200, checkedAt: new Date(base + 45_000) });

    // Unauthenticated -> 401
    await request(app).get('/api/v1/incidents').expect(401);

    // User A list all (paginated limit=1)
    const page1 = await request(app)
      .get('/api/v1/incidents?page=1&limit=1')
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(page1.body.data.items.length, 1);
    assert.equal(page1.body.data.pagination.total, 2);

    // Filter by status=OPEN
    const openOnly = await request(app)
      .get('/api/v1/incidents?status=OPEN')
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(openOnly.body.data.items.length, 1);
    assert.equal(openOnly.body.data.items[0].status, 'OPEN');

    // Active endpoint
    const activeRes = await request(app)
      .get('/api/v1/incidents/active')
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(activeRes.body.data.total, 1);

    // Stats endpoint
    const statsRes = await request(app)
      .get('/api/v1/incidents/stats')
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(statsRes.body.data.stats.total, 2);
    assert.equal(statsRes.body.data.stats.open, 1);
    assert.equal(statsRes.body.data.stats.resolved, 1);
    assert.equal(statsRes.body.data.stats.averageDurationSeconds, 30);

    // Incident details + timeline + checks
    const incidentId = openOnly.body.data.items[0].id;
    const detailsRes = await request(app)
      .get(`/api/v1/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(detailsRes.body.data.incident.id, incidentId);
    assert.ok(detailsRes.body.data.timeline.length >= 1);
    assert.ok(detailsRes.body.data.checks.length >= 2);

    // Website-specific incidents
    const siteIncRes = await request(app)
      .get(`/api/v1/websites/${site1._id}/incidents`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(siteIncRes.body.data.items.length, 1);

    // Cross-user isolation: User B sees 0 incidents and gets 404 on User A's incident & website
    const userBList = await request(app)
      .get('/api/v1/incidents')
      .set('Authorization', `Bearer ${userB.token}`)
      .expect(200);
    assert.equal(userBList.body.data.items.length, 0);

    await request(app)
      .get(`/api/v1/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${userB.token}`)
      .expect(404);

    await request(app)
      .get(`/api/v1/websites/${site1._id}/incidents`)
      .set('Authorization', `Bearer ${userB.token}`)
      .expect(404);
  });
});
