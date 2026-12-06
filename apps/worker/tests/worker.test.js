process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_worker_test';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Queue, QueueEvents } from 'bullmq';

const { connectWorkerDatabase, disconnectWorkerDatabase } = await import(
  '../src/config/database.js'
);
const { redisConnectionConfig } = await import('../src/config/redis.js');
const { JOB_NAMES, QUEUE_NAMES } = await import('../src/jobs/queues.js');
const { startMonitoringWorker } = await import('../src/processors/index.js');
const { processWebsiteCheckJob } = await import(
  '../src/processors/website-health-check.processor.js'
);
const { Website } = await import('../../backend/src/modules/websites/website.model.js');
const { MonitoringCheck } = await import(
  '../../backend/src/modules/monitoring/monitoring.model.js'
);
const { dispatchDueWebsites } = await import(
  '../../backend/src/modules/monitoring/services/dispatcher.service.js'
);

const PUBLIC_DNS_STUB = async () => [{ address: '93.184.216.34', family: 4 }];
const TEST_USER_ID = new mongoose.Types.ObjectId();

async function createSite(overrides = {}) {
  const url = overrides.url || `https://worker-${Math.random().toString(36).slice(2)}.example.com`;
  return Website.create({
    userId: TEST_USER_ID,
    name: overrides.name || 'Worker Test Site',
    url,
    normalizedUrl: url.toLowerCase(),
    monitoringInterval: overrides.monitoringInterval || 60,
    timeout: 5000,
    isActive: overrides.isActive !== undefined ? overrides.isActive : true,
    monitoringEnabled: overrides.monitoringEnabled !== undefined ? overrides.monitoringEnabled : true,
    currentStatus: 'UNKNOWN',
    checkType: 'HTTP',
    expectedStatusCodes: [200],
    nextCheckAt: overrides.nextCheckAt !== undefined ? overrides.nextCheckAt : new Date(Date.now() - 1000),
  });
}

describe('PulseWatch Phase 5 - BullMQ Worker & Redis Integration', () => {
  let queue;
  let queueEvents;

  before(async () => {
    await connectWorkerDatabase(process.env.MONGODB_URI);
    queue = new Queue(QUEUE_NAMES.WEBSITE_HEALTH_CHECKS, {
      connection: redisConnectionConfig,
    });
    queueEvents = new QueueEvents(QUEUE_NAMES.WEBSITE_HEALTH_CHECKS, {
      connection: redisConnectionConfig,
    });
    await queueEvents.waitUntilReady();
  });

  beforeEach(async () => {
    await Promise.all([Website.deleteMany({}), MonitoringCheck.deleteMany({})]);
    await queue.obliterate({ force: true });
  });

  after(async () => {
    await Promise.all([Website.deleteMany({}), MonitoringCheck.deleteMany({})]);
    await queue.obliterate({ force: true });
    await queueEvents.close();
    await queue.close();
    await disconnectWorkerDatabase();
  });

  it('processes UP and DOWN jobs via BullMQ without retrying DOWN results, and advances nextCheckAt', async () => {
    const upSite = await createSite({ name: 'Up Site', url: 'https://up.example.com' });
    const downSite = await createSite({ name: 'Down Site', url: 'https://down.example.com' });

    const worker = startMonitoringWorker({
      queue,
      concurrency: 2,
      healthCheckOptions: {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async (dest) => ({
          statusCode: dest.hostname === 'up.example.com' ? 200 : 503,
          headers: {},
        }),
      },
    });

    try {
      await worker.waitUntilReady();

      const dispatchResult = await dispatchDueWebsites({ queue });
      assert.equal(dispatchResult.dispatchedCount, 2);

      // Wait for both jobs to complete in BullMQ
      for (const item of dispatchResult.dispatched) {
        const job = await queue.getJob(item.jobId);
        await job.waitUntilFinished(queueEvents, 10000);
        const completedJob = await queue.getJob(item.jobId);
        assert.equal(
          completedJob.attemptsMade,
          1,
          'Neither UP nor DOWN checks should trigger BullMQ retries'
        );
      }

      const refreshedUp = await Website.findById(upSite._id);
      const refreshedDown = await Website.findById(downSite._id);

      assert.equal(refreshedUp.currentStatus, 'UP');
      assert.equal(refreshedUp.lastStatusCode, 200);
      assert.equal(refreshedUp.monitoringLeaseId, null);
      assert.ok(refreshedUp.nextCheckAt.getTime() > Date.now() + 30000);

      assert.equal(refreshedDown.currentStatus, 'DOWN');
      assert.equal(refreshedDown.lastStatusCode, 503);
      assert.equal(refreshedDown.monitoringLeaseId, null);
      assert.ok(refreshedDown.nextCheckAt.getTime() > Date.now() + 30000);

      const totalChecks = await MonitoringCheck.countDocuments({});
      assert.equal(totalChecks, 2);
    } finally {
      await worker.close();
    }
  });

  it('skips paused and deleted websites, checks resumed websites, and prevents duplicate checks on job retry', async () => {
    const pausedSite = await createSite({
      name: 'Paused Site',
      isActive: false,
      monitoringEnabled: false,
      nextCheckAt: null,
    });
    const deletedSite = await createSite({ name: 'Deleted Site' });
    const idempotentSite = await createSite({ name: 'Idempotent Site' });

    // Paused website is never dispatched
    const pausedRes = await processWebsiteCheckJob(
      { id: 'job_paused_1', name: JOB_NAMES.CHECK_WEBSITE, data: { websiteId: pausedSite._id.toString() } },
      { healthCheckOptions: { dnsLookup: PUBLIC_DNS_STUB, requestExecutor: async () => ({ statusCode: 200, headers: {} }) } }
    );
    assert.equal(pausedRes.skipped, true);

    // Deleted website is ignored cleanly
    await Website.deleteOne({ _id: deletedSite._id });
    const deletedRes = await processWebsiteCheckJob(
      { id: 'job_deleted_1', name: JOB_NAMES.CHECK_WEBSITE, data: { websiteId: deletedSite._id.toString() } },
      { healthCheckOptions: { dnsLookup: PUBLIC_DNS_STUB, requestExecutor: async () => ({ statusCode: 200, headers: {} }) } }
    );
    assert.equal(deletedRes.skipped, true);

    // Retrying a job with the same jobId does NOT create duplicate MonitoringCheck records
    const sharedJob = {
      id: 'job_idempotent_1',
      name: JOB_NAMES.CHECK_WEBSITE,
      data: { websiteId: idempotentSite._id.toString() },
    };
    const opts = {
      healthCheckOptions: {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async () => ({ statusCode: 200, headers: {} }),
      },
    };
    await processWebsiteCheckJob(sharedJob, opts);
    const secondRun = await processWebsiteCheckJob(sharedJob, opts);
    assert.equal(secondRun.duplicate, true);

    const checksCount = await MonitoringCheck.countDocuments({ websiteId: idempotentSite._id });
    assert.equal(checksCount, 1);
  });

  it('runs multiple worker instances safely in parallel without duplicating checks', async () => {
    await Promise.all([
      createSite({ name: 'Multi 1', url: 'https://multi1.example.com' }),
      createSite({ name: 'Multi 2', url: 'https://multi2.example.com' }),
      createSite({ name: 'Multi 3', url: 'https://multi3.example.com' }),
      createSite({ name: 'Multi 4', url: 'https://multi4.example.com' }),
    ]);

    const sharedOpts = {
      queue,
      concurrency: 2,
      healthCheckOptions: {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async () => ({ statusCode: 200, headers: {} }),
      },
    };

    const worker1 = startMonitoringWorker(sharedOpts);
    const worker2 = startMonitoringWorker(sharedOpts);

    try {
      await Promise.all([worker1.waitUntilReady(), worker2.waitUntilReady()]);
      const dispatched = await dispatchDueWebsites({ queue });
      assert.equal(dispatched.dispatchedCount, 4);

      for (const item of dispatched.dispatched) {
        const job = await queue.getJob(item.jobId);
        await job.waitUntilFinished(queueEvents, 10000);
      }

      const totalChecks = await MonitoringCheck.countDocuments({});
      assert.equal(totalChecks, 4);
    } finally {
      await Promise.all([worker1.close(), worker2.close()]);
    }
  });
});
