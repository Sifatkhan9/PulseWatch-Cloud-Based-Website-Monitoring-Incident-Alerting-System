process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_scheduler_test';
process.env.AUTH_RATE_LIMIT_MAX = '500';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

const { env } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { User, USER_ROLES } = await import('../src/modules/auth/models/user.model.js');
const { RefreshSession } = await import('../src/modules/auth/models/refreshSession.model.js');
const { Website } = await import('../src/modules/websites/website.model.js');
const { MonitoringCheck } = await import('../src/modules/monitoring/monitoring.model.js');
const { dispatchDueWebsites } = await import(
  '../src/modules/monitoring/services/dispatcher.service.js'
);
const { MONITORING_JOB_NAMES, closeMonitoringQueue } = await import(
  '../src/modules/monitoring/queue/monitoring.queue.js'
);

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

describe('PulseWatch Phase 5 - Distributed Dispatcher & Scheduling API', () => {
  let userA;

  before(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
    ]);
    userA = await registerUser('Scheduler User', 'sched@example.com');
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
    ]);
    await closeMonitoringQueue();
    await mongoose.disconnect();
  });

  it('sets scheduling defaults on create, updates nextCheckAt on interval change, and handles pause/resume', async () => {
    const created = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Scheduled App', url: 'https://sched.example.com', monitoringInterval: 60 })
      .expect(201);

    const site = created.body.data.website;
    assert.equal(site.monitoringEnabled, true);
    assert.ok(site.nextCheckAt);

    // Pause -> monitoringEnabled false & nextCheckAt null
    const paused = await request(app)
      .patch(`/api/v1/websites/${site.id}/pause`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(paused.body.data.website.monitoringEnabled, false);
    assert.equal(paused.body.data.website.nextCheckAt, null);

    // Resume -> monitoringEnabled true & nextCheckAt restored
    const resumed = await request(app)
      .patch(`/api/v1/websites/${site.id}/resume`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);
    assert.equal(resumed.body.data.website.monitoringEnabled, true);
    assert.ok(resumed.body.data.website.nextCheckAt);

    // Interval change recalculates nextCheckAt
    const beforeUpdate = new Date(resumed.body.data.website.nextCheckAt).getTime();
    const updated = await request(app)
      .patch(`/api/v1/websites/${site.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ monitoringInterval: 300 })
      .expect(200);
    const afterUpdate = new Date(updated.body.data.website.nextCheckAt).getTime();
    assert.ok(afterUpdate > beforeUpdate + 200 * 1000);
  });

  it('prevents duplicate claims across concurrent dispatchers, recovers expired leases, and rolls back on enqueue error', async () => {
    await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Due Site 1', url: 'https://due1.example.com' })
      .expect(201);

    await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Due Site 2', url: 'https://due2.example.com' })
      .expect(201);

    const enqueued = [];
    const mockQueue = {
      async add(name, data, opts) {
        enqueued.push({ name, data, opts });
      },
    };

    // Run 4 concurrent dispatchers simultaneously against the same 2 due websites
    const results = await Promise.all([
      dispatchDueWebsites({ queue: mockQueue }),
      dispatchDueWebsites({ queue: mockQueue }),
      dispatchDueWebsites({ queue: mockQueue }),
      dispatchDueWebsites({ queue: mockQueue }),
    ]);

    const totalDispatched = results.reduce((sum, r) => sum + r.dispatchedCount, 0);
    assert.equal(totalDispatched, 2, 'Each due website must be claimed exactly once');
    assert.equal(enqueued.length, 2);
    assert.equal(enqueued[0].name, MONITORING_JOB_NAMES.CHECK_WEBSITE);
    assert.ok(enqueued[0].opts.jobId.startsWith('check_'));

    // Running dispatcher again immediately finds 0 due websites (leases still active)
    const secondPass = await dispatchDueWebsites({ queue: mockQueue });
    assert.equal(secondPass.dispatchedCount, 0);

    // Expire leases -> dispatcher recovers and re-claims both websites
    await Website.updateMany({}, { $set: { monitoringLeaseUntil: new Date(Date.now() - 5000) } });
    const recovered = await dispatchDueWebsites({ queue: mockQueue });
    assert.equal(recovered.dispatchedCount, 2);

    // Enqueue failure rolls back lease immediately
    await Website.updateMany({}, { $set: { monitoringLeaseUntil: null, monitoringLeaseId: null } });
    const failingQueue = {
      async add() {
        throw new Error('Redis connection lost');
      },
    };
    await assert.rejects(() => dispatchDueWebsites({ queue: failingQueue }), /Redis connection lost/);
    const stillLeased = await Website.countDocuments({ monitoringLeaseId: { $ne: null } });
    assert.equal(stillLeased, 0, 'Lease must be released when Redis enqueue fails');
  });

  it('exposes GET /api/v1/monitoring/status with user-scoped data and admin-only queue info', async () => {
    await request(app).get('/api/v1/monitoring/status').expect(401);

    await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Status Site', url: 'https://status.example.com' })
      .expect(201);

    const userRes = await request(app)
      .get('/api/v1/monitoring/status')
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);

    assert.equal(userRes.body.data.totalWebsites, 1);
    assert.equal(userRes.body.data.monitoringEnabledCount, 1);
    assert.equal(userRes.body.data.queue, undefined, 'Non-admin users must not see internal queue stats');

    // Promote to admin and verify sanitized queue stats appear
    await User.updateOne({ _id: userA.user.id }, { $set: { role: USER_ROLES.ADMIN } });
    const adminRes = await request(app)
      .get('/api/v1/monitoring/status')
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);

    assert.ok(adminRes.body.data.queue);
    assert.equal(adminRes.body.data.queue.name, 'website-health-checks');
  });
});
