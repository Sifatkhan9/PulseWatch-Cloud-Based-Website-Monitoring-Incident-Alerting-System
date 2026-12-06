import { Queue } from 'bullmq';
import { env } from '../../../config/env.js';
import { redisConnectionOptions } from '../../../config/redis.js';

export const MONITORING_QUEUE_NAME = 'website-health-checks';

export const MONITORING_JOB_NAMES = Object.freeze({
  CHECK_WEBSITE: 'check-website',
  DISPATCH_DUE_CHECKS: 'dispatch-due-checks',
});

export const DISPATCHER_SCHEDULER_ID = 'pulsewatch-due-check-dispatcher';

export function getDefaultMonitoringJobOptions(overrides = {}) {
  return {
    attempts: env.MONITORING_JOB_ATTEMPTS,
    backoff: {
      type: 'exponential',
      delay: env.MONITORING_JOB_BACKOFF_MS,
    },
    removeOnComplete: { count: 200 },
    removeOnFail: { count: 500 },
    ...overrides,
  };
}

let monitoringQueue = null;

export function getMonitoringQueue() {
  if (!monitoringQueue) {
    monitoringQueue = new Queue(MONITORING_QUEUE_NAME, {
      connection: redisConnectionOptions,
      defaultJobOptions: getDefaultMonitoringJobOptions(),
    });
  }
  return monitoringQueue;
}

export async function closeMonitoringQueue() {
  if (!monitoringQueue) return;
  try {
    await monitoringQueue.close();
  } finally {
    monitoringQueue = null;
  }
}
