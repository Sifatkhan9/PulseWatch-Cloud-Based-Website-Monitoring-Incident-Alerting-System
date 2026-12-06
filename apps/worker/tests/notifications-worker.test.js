process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_notif_worker_test';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Queue, QueueEvents } from 'bullmq';

const { connectWorkerDatabase, disconnectWorkerDatabase } = await import(
  '../src/config/database.js'
);
const { redisConnectionConfig } = await import('../src/config/redis.js');
const { JOB_NAMES, QUEUE_NAMES } = await import('../src/jobs/queues.js');
const { startNotificationWorker } = await import('../src/processors/index.js');
const { Notification, NOTIFICATION_STATUSES, NOTIFICATION_TYPES } = await import(
  '../../backend/src/modules/notifications/notification.model.js'
);
const { NotificationPreference } = await import(
  '../../backend/src/modules/notifications/notification-preference.model.js'
);
const { EmailDeliveryError } = await import(
  '../../backend/src/modules/notifications/providers/email-provider.service.js'
);

const TEST_USER_ID = new mongoose.Types.ObjectId();

async function createPendingNotification(overrides = {}) {
  return Notification.create({
    userId: TEST_USER_ID,
    type: overrides.type || NOTIFICATION_TYPES.INCIDENT_OPENED,
    recipient: overrides.recipient || 'sre@example.com',
    subject: overrides.subject || '[PulseWatch] Incident Opened',
    payload: {
      incidentId: 'inc_1',
      websiteName: 'Core API',
      websiteUrl: 'https://api.example.com',
      incidentTitle: 'Core API is down',
      failureReason: 'HTTP 500',
      severity: 'HIGH',
      startedAt: new Date().toISOString(),
    },
    status: NOTIFICATION_STATUSES.QUEUED,
    provider: 'resend',
  });
}

describe('PulseWatch Phase 7 - Email Notification BullMQ Worker', () => {
  let queue;
  let queueEvents;

  before(async () => {
    await connectWorkerDatabase(process.env.MONGODB_URI);
    queue = new Queue(QUEUE_NAMES.EMAIL_NOTIFICATIONS, {
      connection: redisConnectionConfig,
    });
    queueEvents = new QueueEvents(QUEUE_NAMES.EMAIL_NOTIFICATIONS, {
      connection: redisConnectionConfig,
    });
    await queueEvents.waitUntilReady();
  });

  beforeEach(async () => {
    await Promise.all([Notification.deleteMany({}), NotificationPreference.deleteMany({})]);
    await queue.obliterate({ force: true });
  });

  after(async () => {
    await Promise.all([Notification.deleteMany({}), NotificationPreference.deleteMany({})]);
    await queue.obliterate({ force: true });
    await queueEvents.close();
    await queue.close();
    await disconnectWorkerDatabase();
  });

  it('marks notification SENT on provider acceptance, retries transient errors, and stops immediately on permanent errors', async () => {
    const okNotif = await createPendingNotification({ recipient: 'ok@example.com' });
    const transientNotif = await createPendingNotification({ recipient: 'retry@example.com' });
    const permanentNotif = await createPendingNotification({ recipient: 'perm@example.com' });

    const callCounts = new Map();

    const worker = startNotificationWorker({
      queue,
      concurrency: 3,
      emailOptions: {
        customSender: async ({ to }) => {
          const count = (callCounts.get(to) || 0) + 1;
          callCounts.set(to, count);

          if (to === 'ok@example.com') {
            return { provider: 'resend', providerMessageId: 're_msg_100' };
          }

          if (to === 'retry@example.com') {
            if (count === 1) {
              throw new EmailDeliveryError('Provider rate limit (429)', {
                isPermanent: false,
                statusCode: 429,
                provider: 'resend',
              });
            }
            return { provider: 'resend', providerMessageId: 're_msg_retry_ok' };
          }

          throw new EmailDeliveryError('Invalid API key (401)', {
            isPermanent: true,
            statusCode: 401,
            provider: 'resend',
          });
        },
      },
    });

    try {
      await worker.waitUntilReady();

      const jobOk = await queue.add(
        JOB_NAMES.SEND_EMAIL,
        { notificationId: okNotif._id.toString() },
        { attempts: 3, backoff: { type: 'fixed', delay: 100 } }
      );
      const jobTransient = await queue.add(
        JOB_NAMES.SEND_EMAIL,
        { notificationId: transientNotif._id.toString() },
        { attempts: 3, backoff: { type: 'fixed', delay: 100 } }
      );
      const jobPermanent = await queue.add(
        JOB_NAMES.SEND_EMAIL,
        { notificationId: permanentNotif._id.toString() },
        { attempts: 3, backoff: { type: 'fixed', delay: 100 } }
      );

      await jobOk.waitUntilFinished(queueEvents, 10000);
      await jobTransient.waitUntilFinished(queueEvents, 10000);
      await assert.rejects(() => jobPermanent.waitUntilFinished(queueEvents, 10000));

      const dbOk = await Notification.findById(okNotif._id);
      assert.equal(dbOk.status, NOTIFICATION_STATUSES.SENT);
      assert.equal(dbOk.providerMessageId, 're_msg_100');
      assert.equal(dbOk.attempts, 1);

      const dbRetry = await Notification.findById(transientNotif._id);
      assert.equal(dbRetry.status, NOTIFICATION_STATUSES.SENT);
      assert.equal(dbRetry.providerMessageId, 're_msg_retry_ok');
      assert.equal(dbRetry.attempts, 2);

      const dbPerm = await Notification.findById(permanentNotif._id);
      assert.equal(dbPerm.status, NOTIFICATION_STATUSES.FAILED);
      assert.equal(dbPerm.attempts, 1, 'Permanent errors must NOT retry indefinitely');
      assert.equal(callCounts.get('perm@example.com'), 1);
    } finally {
      await worker.close();
    }
  });
});
