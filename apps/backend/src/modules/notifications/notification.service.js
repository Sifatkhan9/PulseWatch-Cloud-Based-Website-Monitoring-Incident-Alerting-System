import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logger } from '../../utils/logger.js';
import { User } from '../auth/models/user.model.js';
import {
  Notification,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_STATUSES,
  NOTIFICATION_TYPES,
} from './notification.model.js';
import { NotificationPreference } from './notification-preference.model.js';
import { renderNotificationEmail } from './templates/email-templates.js';
import {
  checkEmailProviderConfiguration,
  isValidEmailAddress,
} from './providers/email-provider.service.js';
import {
  getDefaultNotificationJobOptions,
  getNotificationQueue,
  NOTIFICATION_JOB_NAMES,
} from './queue/notification.queue.js';

export async function getOrCreateNotificationPreferences(userId) {
  let prefs = await NotificationPreference.findOne({ userId });
  if (!prefs) {
    try {
      prefs = await NotificationPreference.create({
        userId,
        emailEnabled: true,
        incidentOpenedEmail: true,
        incidentResolvedEmail: true,
      });
    } catch (error) {
      if (error?.code === 11000) {
        prefs = await NotificationPreference.findOne({ userId });
      } else {
        throw error;
      }
    }
  }
  return prefs.toJSON();
}

export async function updateNotificationPreferences(userId, updates) {
  const allowed = {};
  if (updates.emailEnabled !== undefined) allowed.emailEnabled = updates.emailEnabled;
  if (updates.incidentOpenedEmail !== undefined) {
    allowed.incidentOpenedEmail = updates.incidentOpenedEmail;
  }
  if (updates.incidentResolvedEmail !== undefined) {
    allowed.incidentResolvedEmail = updates.incidentResolvedEmail;
  }

  const prefs = await NotificationPreference.findOneAndUpdate(
    { userId },
    { $set: allowed },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  return prefs.toJSON();
}

export function isAlertEnabledForType(preferences, type) {
  if (type === NOTIFICATION_TYPES.TEST_EMAIL) return true;
  if (!preferences || !preferences.emailEnabled) return false;
  if (
    type === NOTIFICATION_TYPES.INCIDENT_OPENED ||
    type === NOTIFICATION_TYPES.SSL_EXPIRY_WARNING ||
    type === NOTIFICATION_TYPES.SSL_EXPIRED ||
    type === NOTIFICATION_TYPES.KEYWORD_FAILURE ||
    type === NOTIFICATION_TYPES.API_FAILURE
  ) {
    return Boolean(preferences.incidentOpenedEmail);
  }
  if (
    type === NOTIFICATION_TYPES.INCIDENT_RESOLVED ||
    type === NOTIFICATION_TYPES.MONITOR_RECOVERY
  ) {
    return Boolean(preferences.incidentResolvedEmail);
  }
  return false;
}

export async function publishNotificationToQueue(notification, options = {}) {
  const queue = options.queue || getNotificationQueue();
  const jobId = `notify_${notification._id.toString()}`;

  await queue.add(
    NOTIFICATION_JOB_NAMES.SEND_EMAIL,
    {
      notificationId: notification._id.toString(),
    },
    {
      ...getDefaultNotificationJobOptions(options.jobOptions),
      jobId,
    }
  );

  const updated = await Notification.findOneAndUpdate(
    { _id: notification._id, status: NOTIFICATION_STATUSES.PENDING },
    {
      $set: {
        status: NOTIFICATION_STATUSES.QUEUED,
        queuedAt: new Date(),
      },
    },
    { new: true }
  );

  return updated || notification;
}

/**
 * Outbox dispatcher: publishes any PENDING notification intents to BullMQ and
 * marks them QUEUED only after queue publication succeeds. Guarantees Redis
 * downtime never silently drops notifications.
 */
export async function dispatchPendingNotifications({
  queue,
  batchLimit = 50,
  jobOptions = {},
} = {}) {
  const targetQueue = queue || getNotificationQueue();

  const pending = await Notification.find({
    status: NOTIFICATION_STATUSES.PENDING,
  })
    .sort({ createdAt: 1 })
    .limit(batchLimit);

  const published = [];

  for (const notification of pending) {
    try {
      await publishNotificationToQueue(notification, { queue: targetQueue, jobOptions });
      published.push(notification._id.toString());
    } catch (error) {
      logger.warn(
        'Notifications',
        `Failed to publish notification ${notification._id} to queue; will retry via outbox`,
        error.message
      );
      break;
    }
  }

  return {
    publishedCount: published.length,
    published,
  };
}

/**
 * Persists a PENDING notification intent for an incident lifecycle event and
 * triggers a non-blocking best-effort publish to the email-notifications queue.
 */
export async function createIncidentNotificationIntent({
  userId,
  website,
  incident,
  incidentEvent,
  type,
  queue = null,
  skipImmediatePublish = false,
}) {
  if (!incidentEvent?._id) {
    return { created: false, reason: 'missing_incident_event' };
  }

  const [user, preferences] = await Promise.all([
    User.findById(userId).lean(),
    getOrCreateNotificationPreferences(userId),
  ]);

  if (!user || !user.isActive || !isValidEmailAddress(user.email)) {
    return { created: false, reason: 'invalid_or_inactive_recipient' };
  }

  if (!isAlertEnabledForType(preferences, type)) {
    return { created: false, reason: 'disabled_by_preferences' };
  }

  const payload = {
    incidentId: incident._id.toString(),
    websiteName: website?.name || 'Monitored Website',
    websiteUrl: website?.url || '',
    incidentTitle: incident.title,
    failureReason: incident.failureMessage || incident.failureType || 'Health check failed',
    severity: incident.severity,
    startedAt: incident.startedAt ? new Date(incident.startedAt).toISOString() : null,
    resolvedAt: incident.resolvedAt ? new Date(incident.resolvedAt).toISOString() : null,
    durationSeconds: incident.durationSeconds ?? null,
  };

  const { subject } = renderNotificationEmail({ type, payload });

  let notification;
  try {
    notification = await Notification.create({
      userId,
      websiteId: website?._id || incident.websiteId,
      incidentId: incident._id,
      incidentEventId: incidentEvent._id,
      type,
      channel: NOTIFICATION_CHANNELS.EMAIL,
      recipient: user.email,
      subject,
      payload,
      status: NOTIFICATION_STATUSES.PENDING,
      provider: env.EMAIL_PROVIDER,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return { created: false, reason: 'duplicate_event' };
    }
    throw error;
  }

  if (!skipImmediatePublish && env.NODE_ENV !== 'test') {
    try {
      notification = await publishNotificationToQueue(notification, { queue });
    } catch (error) {
      // Leave status as PENDING; outbox dispatcher will publish once Redis is available
      logger.warn(
        'Notifications',
        `Immediate enqueue failed for ${notification._id}; retained as PENDING in outbox`,
        error.message
      );
    }
  } else if (!skipImmediatePublish && queue) {
    try {
      notification = await publishNotificationToQueue(notification, { queue });
    } catch {
      // Retained as PENDING in outbox
    }
  }

  return { created: true, notification: notification.toJSON() };
}

/**
 * Creates a deduplicated, cooldown-aware email notification intent for advanced monitors
 * (SSL expiry warnings, SSL failures, keyword failures, API failures, and recoveries).
 */
export async function createAdvancedMonitorNotificationIntent({
  userId,
  monitor,
  incident = null,
  incidentEvent = null,
  type,
  failureReason = '',
  severity = 'HIGH',
  cooldownMs = env.NOTIFICATION_COOLDOWN_MS,
  queue = null,
  skipImmediatePublish = false,
}) {
  const [user, preferences] = await Promise.all([
    User.findById(userId).lean(),
    getOrCreateNotificationPreferences(userId),
  ]);

  if (!user || !isValidEmailAddress(user.email)) {
    return { created: false, reason: 'invalid_user_email' };
  }

  if (!isAlertEnabledForType(preferences, type)) {
    return { created: false, reason: 'disabled_by_preferences' };
  }

  const dedupeKey = `${monitor._id.toString()}:${type}`;
  if (cooldownMs > 0 && type !== NOTIFICATION_TYPES.MONITOR_RECOVERY) {
    const cutoff = new Date(Date.now() - cooldownMs);
    const recent = await Notification.findOne({
      userId,
      monitorId: monitor._id,
      type,
      dedupeKey,
      createdAt: { $gte: cutoff },
    }).lean();

    if (recent) {
      return { created: false, reason: 'cooldown_active' };
    }
  }

  const payload = {
    monitorName: monitor.name,
    monitoringType: monitor.monitoringType,
    targetUrl: monitor.targetUrl,
    incidentId: incident?._id?.toString() || incident?.id || null,
    incidentTitle: incident?.title || `${monitor.name} ${type}`,
    severity: incident?.severity || severity,
    failureReason,
    startedAt: incident?.startedAt || new Date().toISOString(),
    resolvedAt: incident?.resolvedAt || null,
  };

  const { subject } = renderNotificationEmail({ type, payload });

  let notification;
  try {
    notification = await Notification.create({
      userId,
      websiteId: monitor.websiteId || null,
      monitorId: monitor._id,
      incidentId: incident?._id || null,
      incidentEventId: incidentEvent?._id || null,
      type,
      channel: NOTIFICATION_CHANNELS.EMAIL,
      recipient: user.email,
      subject,
      payload,
      dedupeKey,
      status: NOTIFICATION_STATUSES.PENDING,
      provider: env.EMAIL_PROVIDER,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return { created: false, reason: 'duplicate_event' };
    }
    throw error;
  }

  if (!skipImmediatePublish) {
    try {
      notification = await publishNotificationToQueue(notification, { queue });
    } catch {
      // Retained as PENDING in outbox
    }
  }

  return { created: true, notification: notification.toJSON() };
}

export async function createTestEmailNotification(user, options = {}) {
  const providerCheck = checkEmailProviderConfiguration(options.config);
  if (!providerCheck.configured) {
    throw new AppError(
      `Email provider (${providerCheck.provider}) is not configured: ${providerCheck.reason}`,
      503
    );
  }

  if (!isValidEmailAddress(user.email)) {
    throw new AppError('Your account does not have a valid email address', 400);
  }

  const payload = {
    recipientName: user.name,
  };
  const { subject } = renderNotificationEmail({
    type: NOTIFICATION_TYPES.TEST_EMAIL,
    payload,
  });

  let notification = await Notification.create({
    userId: user.id,
    type: NOTIFICATION_TYPES.TEST_EMAIL,
    channel: NOTIFICATION_CHANNELS.EMAIL,
    recipient: user.email,
    subject,
    payload,
    status: NOTIFICATION_STATUSES.PENDING,
    provider: providerCheck.provider,
  });

  try {
    notification = await publishNotificationToQueue(notification, {
      queue: options.queue,
    });
  } catch (error) {
    logger.warn(
      'Notifications',
      `Test email ${notification._id} saved as PENDING; queue unavailable`,
      error.message
    );
  }

  return {
    notification: notification.toJSON(),
    provider: providerCheck.provider,
  };
}

export async function listNotifications(userId, query) {
  const { page, limit, type, status } = query;

  const filter = { userId };
  if (type && type !== 'all') filter.type = type;
  if (status && status !== 'all') filter.status = status;

  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Notification.find(filter)
      .populate('websiteId', 'name url')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Notification.countDocuments(filter),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: items.map((doc) => doc.toJSON()),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

export async function getNotificationById(userId, notificationId) {
  const notification = await Notification.findOne({ _id: notificationId, userId }).populate(
    'websiteId',
    'name url'
  );

  if (!notification) {
    throw new AppError('Notification not found', 404);
  }

  return notification.toJSON();
}
