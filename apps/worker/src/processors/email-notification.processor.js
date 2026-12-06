import { UnrecoverableError } from 'bullmq';
import {
  Notification,
  NOTIFICATION_STATUSES,
} from '../../../backend/src/modules/notifications/notification.model.js';
import {
  dispatchPendingNotifications,
  getOrCreateNotificationPreferences,
  isAlertEnabledForType,
} from '../../../backend/src/modules/notifications/notification.service.js';
import { renderNotificationEmail } from '../../../backend/src/modules/notifications/templates/email-templates.js';
import {
  EmailDeliveryError,
  isValidEmailAddress,
  sendEmail,
} from '../../../backend/src/modules/notifications/providers/email-provider.service.js';
import { JOB_NAMES } from '../jobs/queues.js';

function sanitizeErrorText(msg) {
  return String(msg || 'Email delivery failed')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 500);
}

export async function processSendEmailJob(job, deps = {}) {
  const { notificationId } = job.data || {};
  if (!notificationId) {
    return { skipped: true, reason: 'Missing notificationId' };
  }

  const notification = await Notification.findById(notificationId);
  if (!notification) {
    return { skipped: true, reason: 'Notification record not found' };
  }

  if (notification.status === NOTIFICATION_STATUSES.SENT) {
    return { skipped: true, reason: 'Notification already sent', id: notification._id.toString() };
  }

  const nextAttempts = (notification.attempts || 0) + 1;
  const maxAttempts = job.opts?.attempts || 4;

  if (!isValidEmailAddress(notification.recipient)) {
    notification.status = NOTIFICATION_STATUSES.FAILED;
    notification.attempts = nextAttempts;
    notification.failedAt = new Date();
    notification.lastError = 'Invalid recipient email address';
    await notification.save();
    throw new UnrecoverableError('Invalid recipient email address');
  }

  const preferences = await getOrCreateNotificationPreferences(notification.userId);
  if (!isAlertEnabledForType(preferences, notification.type)) {
    notification.status = NOTIFICATION_STATUSES.FAILED;
    notification.attempts = nextAttempts;
    notification.failedAt = new Date();
    notification.lastError = 'Disabled by user notification preferences';
    await notification.save();
    return { skipped: true, reason: 'Disabled by user preferences' };
  }

  const rendered = renderNotificationEmail({
    type: notification.type,
    payload: notification.payload || {},
    frontendUrl: deps.frontendUrl,
  });

  try {
    const providerResult = await sendEmail(
      {
        to: notification.recipient,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: notification._id.toString(),
      },
      deps.emailOptions || {}
    );

    notification.status = NOTIFICATION_STATUSES.SENT;
    notification.attempts = nextAttempts;
    notification.provider = providerResult?.provider || notification.provider;
    notification.providerMessageId = providerResult?.providerMessageId || null;
    notification.sentAt = new Date();
    notification.lastError = null;
    await notification.save();

    return {
      sent: true,
      id: notification._id.toString(),
      provider: notification.provider,
      providerMessageId: notification.providerMessageId,
    };
  } catch (error) {
    const errorMessage = sanitizeErrorText(error?.message);
    const isPermanent = Boolean(error instanceof EmailDeliveryError && error.isPermanent);
    const isFinalAttempt = nextAttempts >= maxAttempts;

    notification.attempts = nextAttempts;
    notification.lastError = errorMessage;

    if (isPermanent || isFinalAttempt) {
      notification.status = NOTIFICATION_STATUSES.FAILED;
      notification.failedAt = new Date();
      await notification.save();

      if (isPermanent) {
        throw new UnrecoverableError(errorMessage);
      }
      throw error;
    }

    await notification.save();
    throw error;
  }
}

export async function processNotificationJob(job, deps = {}) {
  if (job.name === JOB_NAMES.DISPATCH_OUTBOX) {
    return dispatchPendingNotifications({
      queue: deps.queue,
      jobOptions: deps.jobOptions,
    });
  }

  if (job.name === JOB_NAMES.SEND_EMAIL) {
    return processSendEmailJob(job, deps);
  }

  throw new Error(`Unknown notification job type: ${job.name}`);
}
