import { Queue } from 'bullmq';
import { env } from '../../../config/env.js';
import { redisConnectionOptions } from '../../../config/redis.js';

export const EMAIL_NOTIFICATIONS_QUEUE_NAME = 'email-notifications';

export const NOTIFICATION_JOB_NAMES = Object.freeze({
  SEND_EMAIL: 'send-email',
  DISPATCH_OUTBOX: 'dispatch-pending-notifications',
});

export const NOTIFICATION_OUTBOX_SCHEDULER_ID = 'pulsewatch-notification-outbox-dispatcher';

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

let notificationQueue = null;

export function getNotificationQueue() {
  if (!notificationQueue) {
    notificationQueue = new Queue(EMAIL_NOTIFICATIONS_QUEUE_NAME, {
      connection: redisConnectionOptions,
      defaultJobOptions: getDefaultNotificationJobOptions(),
    });
  }
  return notificationQueue;
}

export async function closeNotificationQueue() {
  if (!notificationQueue) return;
  try {
    await notificationQueue.close();
  } finally {
    notificationQueue = null;
  }
}
