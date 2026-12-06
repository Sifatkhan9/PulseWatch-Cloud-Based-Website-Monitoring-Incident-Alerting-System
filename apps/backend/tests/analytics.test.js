process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_analytics_test';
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
const { calculateAvailabilityFromChecks } = await import(
  '../src/modules/analytics/analytics.aggregation.js'
);
const { escapeCsvCell } = await import('../src/modules/analytics/analytics.service.js');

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
  const url = overrides.url || `https://an-${Math.random().toString(36).slice(2)}.example.com`;
  return Website.create({
    userId,
    name: overrides.name || 'Analytics Site',
    url,
    normalizedUrl: url.toLowerCase(),
    monitoringInterval: overrides.monitoringInterval || 60,
    timeout: 5000,
    isActive: true,
    monitoringEnabled: true,
    currentStatus: 'UP',
    checkType: 'HTTP',
    expectedStatusCodes: [200],
    createdAt: overrides.createdAt || new Date('2026-12-01T00:00:00.000Z'),
  });
}

describe('PulseWatch Phase 8 - Website Analytics, Availability & CSV Export', () => {
  let userA;
  let userB;

  before(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await MonitoringCheck.syncIndexes();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
    ]);

    userA = await registerUser('Alice Analytics', 'alice.an@example.com');
    userB = await registerUser('Bob Other', 'bob.an@example.com');
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  describe('Interval-Based Uptime & Availability Math', () => {
    it('handles all-UP, all-DOWN, mixed UP/DOWN, missing/paused gaps, activation boundary, and empty history', () => {
      const start = new Date('2026-12-05T10:00:00.000Z');
      const end = new Date('2026-12-05T10:10:00.000Z'); // 600s window
      const window = { start, end, effectiveEnd: end };
      const website = { monitoringInterval: 60, createdAt: new Date('2026-12-01T00:00:00.000Z') };

      // 1. Empty history -> INSUFFICIENT_DATA, null percentage
      const emptyRes = calculateAvailabilityFromChecks([], { window, website });
      assert.equal(emptyRes.uptimePercentage, null);
      assert.equal(emptyRes.dataStatus, 'INSUFFICIENT_DATA');
      assert.equal(emptyRes.unknownSeconds, 600);

      // 2. All UP (every 60s for 10 min) -> 100%
      const allUpChecks = Array.from({ length: 10 }, (_, i) => ({
        status: 'UP',
        checkedAt: new Date(start.getTime() + i * 60_000),
      }));
      const upRes = calculateAvailabilityFromChecks(allUpChecks, { window, website });
      assert.equal(upRes.uptimePercentage, 100);
      assert.equal(upRes.upSeconds, 600);
      assert.equal(upRes.downSeconds, 0);

      // 3. All DOWN -> 0%
      const allDownChecks = allUpChecks.map((c) => ({ ...c, status: 'DOWN' }));
      const downRes = calculateAvailabilityFromChecks(allDownChecks, { window, website });
      assert.equal(downRes.uptimePercentage, 0);
      assert.equal(downRes.downSeconds, 600);

      // 4. Mixed: 6 minutes UP, 4 minutes DOWN -> 60%
      const mixedChecks = allUpChecks.map((c, i) => ({
        ...c,
        status: i < 6 ? 'UP' : 'DOWN',
      }));
      const mixedRes = calculateAvailabilityFromChecks(mixedChecks, { window, website });
      assert.equal(mixedRes.uptimePercentage, 60);
      assert.equal(mixedRes.upSeconds, 360);
      assert.equal(mixedRes.downSeconds, 240);

      // 5. Large paused/missing gap: 1 UP check at t=0, nothing for 10 min -> capped at 180s observed, 420s unknown
      const gappedRes = calculateAvailabilityFromChecks(
        [{ status: 'UP', checkedAt: start }],
        { window, website }
      );
      assert.equal(gappedRes.observedSeconds, 180);
      assert.equal(gappedRes.unknownSeconds, 420);
      assert.equal(gappedRes.downSeconds, 0, 'Paused/unobserved gaps must never count as downtime');
      assert.equal(gappedRes.dataStatus, 'PARTIAL');

      // 6. Website created mid-window (at 10:05) -> totalWindowSeconds clamped to 300s
      const lateWebsite = { monitoringInterval: 60, createdAt: new Date('2026-12-05T10:05:00.000Z') };
      const lateChecks = Array.from({ length: 5 }, (_, i) => ({
        status: 'UP',
        checkedAt: new Date('2026-12-05T10:05:00.000Z').getTime() + i * 60_000,
      })).map((c) => ({ status: c.status, checkedAt: new Date(c.checkedAt) }));
      const lateRes = calculateAvailabilityFromChecks(lateChecks, { window, website: lateWebsite });
      assert.equal(lateRes.totalWindowSeconds, 300);
      assert.equal(lateRes.uptimePercentage, 100);
    });
  });

  describe('API Aggregations, Comparison, Security & CSV Export', () => {
    it('returns accurate response times, incident stats, time-series, comparison, and enforces date & ownership rules', async () => {
      const site1 = await createSite(userA.user.id, { name: 'Fast Store', url: 'https://fast.example.com' });
      const site2 = await createSite(userA.user.id, { name: '=CMD|calc', url: 'https://csv,test.example.com' });

      const from = '2026-12-05T00:00:00.000Z';
      const to = '2026-12-05T23:59:59.000Z';

      await MonitoringCheck.insertMany([
        { websiteId: site1._id, userId: userA.user.id, status: 'UP', statusCode: 200, responseTime: 100, checkedAt: new Date('2026-12-05T10:00:00.000Z') },
        { websiteId: site1._id, userId: userA.user.id, status: 'UP', statusCode: 200, responseTime: 200, checkedAt: new Date('2026-12-05T10:01:00.000Z') },
        { websiteId: site1._id, userId: userA.user.id, status: 'UP', statusCode: 200, responseTime: 300, checkedAt: new Date('2026-12-05T10:02:00.000Z') },
        { websiteId: site1._id, userId: userA.user.id, status: 'DOWN', statusCode: 500, responseTime: 900, errorType: 'HTTP_ERROR', checkedAt: new Date('2026-12-05T10:03:00.000Z') },
      ]);

      await Incident.create({
        websiteId: site1._id,
        userId: userA.user.id,
        title: 'Fast Store outage',
        description: 'Test outage',
        status: 'RESOLVED',
        severity: 'HIGH',
        startedAt: new Date('2026-12-05T10:03:00.000Z'),
        lastFailureAt: new Date('2026-12-05T10:04:00.000Z'),
        resolvedAt: new Date('2026-12-05T10:08:00.000Z'),
        durationSeconds: 300,
      });

      // Invalid custom date ranges -> 400
      await request(app)
        .get('/api/v1/analytics/overview?range=custom&from=2026-12-06T00:00:00.000Z&to=2026-12-05T00:00:00.000Z')
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(400);

      await request(app)
        .get('/api/v1/analytics/overview?range=custom&from=2024-01-01T00:00:00.000Z&to=2026-12-05T00:00:00.000Z')
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(400);

      // Website analytics (response time stats + incident stats + hourly buckets)
      const siteRes = await request(app)
        .get(`/api/v1/analytics/websites/${site1._id}?range=custom&from=${from}&to=${to}`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      const { responseTime, incidents, timeSeries, window } = siteRes.body.data;
      assert.equal(window.bucketUnit, 'hour');
      assert.equal(responseTime.averageMs, 200);
      assert.equal(responseTime.minMs, 100);
      assert.equal(responseTime.maxMs, 300);
      assert.equal(responseTime.medianMs, 200);
      assert.equal(responseTime.failedSampleCount, 1);
      assert.equal(incidents.total, 1);
      assert.equal(incidents.totalDowntimeSeconds, 300);
      assert.ok(timeSeries.some((pt) => pt.hasData === false && pt.uptimePercentage === null));

      // Cross-user isolation -> User B gets 404
      await request(app)
        .get(`/api/v1/analytics/websites/${site1._id}?range=24h`)
        .set('Authorization', `Bearer ${userB.token}`)
        .expect(404);

      // Compare endpoint: site1 has data, site2 has insufficient data -> no misleading rankings
      const compareRes = await request(app)
        .get(`/api/v1/analytics/compare?range=custom&from=${from}&to=${to}`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);
      assert.equal(compareRes.body.data.items.length, 2);
      assert.equal(compareRes.body.data.rankings, null);

      // CSV export + formula injection protection
      assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
      assert.equal(escapeCsvCell('+1+1'), "'+1+1");
      assert.equal(escapeCsvCell('a, "b"'), '"a, ""b"""');

      const csvRes = await request(app)
        .get(`/api/v1/analytics/export?range=custom&from=${from}&to=${to}`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.match(csvRes.headers['content-type'], /text\/csv/i);
      assert.match(csvRes.headers['content-disposition'], /attachment; filename="pulsewatch-analytics-/i);
      assert.ok(csvRes.text.includes("'=CMD|calc"));
      assert.ok(csvRes.text.includes('"https://csv,test.example.com"'));
    });
  });
});
