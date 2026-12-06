import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { redisConnectionConfig } from '../config/redis.js';

export const QUEUE_NAMES = Object.freeze({
  WEBSITE_HEALTH_CHECKS: 'website-health-checks',
  EMAIL_NOTIFICATIONS: 'email-notifications',
});

export const JOB_NAMES = Object.freeze({
  CHECK_WEBSITE: 'check-website',
  CHECK_SSL_MONITOR: 'check-ssl-monitor',
  CHECK_KEYWORD_MONITOR: 'check-keyword-monitor',
  CHECK_API_MONITOR: 'check-api-monitor',
  DISPATCH_DUE_CHECKS: 'dispatch-due-checks',
  SEND_EMAIL: 'send-email',
  DISPATCH_OUTBOX: 'dispatch-pending-notifications',
});

export const DISPATCHER_SCHEDULER_ID = 'pulsewatch-due-check-dispatcher';
export const NOTIFICATION_OUTBOX_SCHEDULER_ID = 'pulsewatch-notification-outbox-dispatcher';

export function getDefaultJobOptions(overrides = {}) {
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

export function getDefaultNotificationJobOptions(overrides = {}) {
  return {
    attempts: env.NOTIFICATION_JOB_ATTEMPTS,
    backoff: {
      type: 'exponential',
      delay: env.NOTIFICATION_JOB_BACKOFF_MS,
    },
    removeOnComplete: { count: 200 },
    removeOnFail: { count: 500 },
    ...overrides,
  };
}

export function createMonitoringQueue(connection = redisConnectionConfig) {
  return new Queue(QUEUE_NAMES.WEBSITE_HEALTH_CHECKS, {
    connection,
    defaultJobOptions: getDefaultJobOptions(),
  });
}

export function createNotificationQueue(connection = redisConnectionConfig) {
  return new Queue(QUEUE_NAMES.EMAIL_NOTIFICATIONS, {
    connection,
    defaultJobOptions: getDefaultNotificationJobOptions(),
  });
}

export async function ensureDueCheckScheduler(
  queue,
  intervalMs = env.MONITORING_DISPATCH_INTERVAL
) {
  await queue.upsertJobScheduler(
    DISPATCHER_SCHEDULER_ID,
    { every: intervalMs },
    {
      name: JOB_NAMES.DISPATCH_DUE_CHECKS,
      data: { source: 'scheduler' },
      opts: {
        attempts: 1,
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    }
  );
}

export async function ensureNotificationOutboxScheduler(
  queue,
  intervalMs = env.NOTIFICATION_DISPATCH_INTERVAL
) {
  await queue.upsertJobScheduler(
    NOTIFICATION_OUTBOX_SCHEDULER_ID,
    { every: intervalMs },
    {
      name: JOB_NAMES.DISPATCH_OUTBOX,
      data: { source: 'scheduler' },
      opts: {
        attempts: 1,
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    }
  );
}
