import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logger } from '../../utils/logger.js';
import { Website, WEBSITE_STATUSES } from '../websites/website.model.js';
import { MonitoringCheck, MONITORING_ERROR_TYPES } from '../monitoring/monitoring.model.js';
import {
  Incident,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
} from './incident.model.js';
import { IncidentEvent, INCIDENT_EVENT_TYPES } from './incident-event.model.js';
import { createIncidentNotificationIntent } from '../notifications/notification.service.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';

const SEVERITY_RANK = Object.freeze({
  [INCIDENT_SEVERITIES.LOW]: 1,
  [INCIDENT_SEVERITIES.MEDIUM]: 2,
  [INCIDENT_SEVERITIES.HIGH]: 3,
  [INCIDENT_SEVERITIES.CRITICAL]: 4,
});

function sanitizeMessage(text, fallback = 'Monitoring event recorded') {
  const cleaned = String(text || fallback)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || fallback).slice(0, 500);
}

/**
 * Operational severity heuristic based on failure classification and persistence.
 * Represents technical failure severity rather than business-impact measurement.
 */
export function determineIncidentSeverity({ failureType, statusCode, consecutiveFailures = 2 }) {
  if (
    failureType === MONITORING_ERROR_TYPES.TLS_ERROR ||
    failureType === MONITORING_ERROR_TYPES.DNS_ERROR ||
    failureType === MONITORING_ERROR_TYPES.CONNECTION_ERROR
  ) {
    return INCIDENT_SEVERITIES.CRITICAL;
  }

  if (statusCode != null && statusCode >= 500) {
    return consecutiveFailures >= 4 ? INCIDENT_SEVERITIES.CRITICAL : INCIDENT_SEVERITIES.HIGH;
  }

  if (
    failureType === MONITORING_ERROR_TYPES.TIMEOUT ||
    failureType === MONITORING_ERROR_TYPES.UNSAFE_DESTINATION
  ) {
    return INCIDENT_SEVERITIES.HIGH;
  }

  if (failureType === MONITORING_ERROR_TYPES.HTTP_ERROR) {
    return INCIDENT_SEVERITIES.MEDIUM;
  }

  return INCIDENT_SEVERITIES.LOW;
}

function higherSeverity(current, candidate) {
  return (SEVERITY_RANK[candidate] || 1) > (SEVERITY_RANK[current] || 1) ? candidate : current;
}

async function recordIncidentEvent({
  incidentId,
  websiteId,
  userId,
  checkId = null,
  eventType,
  message,
  metadata = {},
}) {
  try {
    return await IncidentEvent.create({
      incidentId,
      websiteId,
      userId,
      checkId: checkId || null,
      eventType,
      message: sanitizeMessage(message),
      metadata,
    });
  } catch (error) {
    // Idempotency guard: ignore duplicate event for the exact same checkId + eventType
    if (error?.code === 11000) {
      return null;
    }
    throw error;
  }
}

async function updateOpenIncidentOnFailure(openIncident, { website, check, checkedAt, consecutiveFailures }) {
  const candidateSeverity = determineIncidentSeverity({
    failureType: check.errorType,
    statusCode: check.statusCode,
    consecutiveFailures,
  });
  const nextSeverity = higherSeverity(openIncident.severity, candidateSeverity);
  const failureMessage = sanitizeMessage(
    check.errorMessage || (check.statusCode ? `Unexpected HTTP ${check.statusCode}` : 'Endpoint unreachable')
  );

  const updated = await Incident.findOneAndUpdate(
    { _id: openIncident._id, status: INCIDENT_STATUSES.OPEN },
    {
      $inc: { totalFailedChecks: 1 },
      $set: {
        lastFailureAt: checkedAt,
        failureType: check.errorType || openIncident.failureType,
        failureMessage,
        severity: nextSeverity,
      },
    },
    { new: true }
  );

  if (!updated) return null;

  await recordIncidentEvent({
    incidentId: updated._id,
    websiteId: website._id,
    userId: website.userId,
    checkId: check.id,
    eventType: INCIDENT_EVENT_TYPES.FAILURE_CONTINUED,
    message: `Failure continued (${check.errorType || 'DOWN'}${check.statusCode ? `, HTTP ${check.statusCode}` : ''})`,
    metadata: {
      statusCode: check.statusCode ?? null,
      responseTime: check.responseTime ?? null,
      errorType: check.errorType ?? null,
      consecutiveFailures,
    },
  });

  return { action: 'updated', incident: updated.toJSON() };
}

/**
 * Evaluates a newly persisted MonitoringCheck against consecutive failure and
 * recovery thresholds to open, update, or resolve website incidents safely.
 */
export async function evaluateCheckForIncidents({
  website,
  check,
  failureThreshold = env.INCIDENT_FAILURE_THRESHOLD,
  recoveryThreshold = env.INCIDENT_RECOVERY_THRESHOLD,
}) {
  if (!website || !check || check.duplicate || check.skipped) {
    return { action: 'ignored', reason: 'duplicate_or_skipped' };
  }

  if (check.status !== WEBSITE_STATUSES.UP && check.status !== WEBSITE_STATUSES.DOWN) {
    return { action: 'ignored', reason: 'unknown_status' };
  }

  const checkedAt = check.checkedAt instanceof Date ? check.checkedAt : new Date(check.checkedAt);

  // Atomically advance consecutive streaks only if website is still active, enabled,
  // and this check is strictly newer than the last check processed for incidents.
  const streakUpdate =
    check.status === WEBSITE_STATUSES.DOWN
      ? {
          $inc: { consecutiveFailures: 1 },
          $set: { consecutiveSuccesses: 0, lastIncidentProcessedAt: checkedAt },
        }
      : {
          $inc: { consecutiveSuccesses: 1 },
          $set: { consecutiveFailures: 0, lastIncidentProcessedAt: checkedAt },
        };

  const updatedWebsite = await Website.findOneAndUpdate(
    {
      _id: website._id,
      isActive: true,
      monitoringEnabled: true,
      $or: [
        { lastIncidentProcessedAt: null },
        { lastIncidentProcessedAt: { $lt: checkedAt } },
      ],
    },
    streakUpdate,
    { new: true }
  );

  if (!updatedWebsite) {
    return { action: 'ignored', reason: 'stale_or_paused_or_deleted' };
  }

  // CASE B: Website is DOWN
  if (check.status === WEBSITE_STATUSES.DOWN) {
    const existingOpen = await Incident.findOne({
      websiteId: updatedWebsite._id,
      status: INCIDENT_STATUSES.OPEN,
    });

    if (existingOpen) {
      return updateOpenIncidentOnFailure(existingOpen, {
        website: updatedWebsite,
        check,
        checkedAt,
        consecutiveFailures: updatedWebsite.consecutiveFailures,
      });
    }

    if (updatedWebsite.consecutiveFailures < failureThreshold) {
      return {
        action: 'threshold_not_met',
        consecutiveFailures: updatedWebsite.consecutiveFailures,
        failureThreshold,
      };
    }

    const severity = determineIncidentSeverity({
      failureType: check.errorType,
      statusCode: check.statusCode,
      consecutiveFailures: updatedWebsite.consecutiveFailures,
    });
    const failureReason = sanitizeMessage(
      check.errorMessage || (check.statusCode ? `Unexpected HTTP ${check.statusCode}` : 'Endpoint unreachable')
    );

    try {
      const created = await Incident.create({
        websiteId: updatedWebsite._id,
        userId: updatedWebsite.userId,
        title: `${updatedWebsite.name} is down`,
        description: `${updatedWebsite.name} (${updatedWebsite.url}) failed ${updatedWebsite.consecutiveFailures} consecutive health checks: ${failureReason}`.slice(
          0,
          1000
        ),
        status: INCIDENT_STATUSES.OPEN,
        severity,
        startedAt: checkedAt,
        lastFailureAt: checkedAt,
        failureType: check.errorType || MONITORING_ERROR_TYPES.UNKNOWN_ERROR,
        failureMessage: failureReason,
        initialStatusCode: check.statusCode ?? null,
        totalFailedChecks: updatedWebsite.consecutiveFailures,
        totalSuccessfulChecks: 0,
      });

      const openedEvent = await recordIncidentEvent({
        incidentId: created._id,
        websiteId: updatedWebsite._id,
        userId: updatedWebsite.userId,
        checkId: check.id,
        eventType: INCIDENT_EVENT_TYPES.INCIDENT_OPENED,
        message: `Incident opened after ${updatedWebsite.consecutiveFailures} consecutive failed checks: ${failureReason}`,
        metadata: {
          statusCode: check.statusCode ?? null,
          responseTime: check.responseTime ?? null,
          errorType: check.errorType ?? null,
          consecutiveFailures: updatedWebsite.consecutiveFailures,
        },
      });

      if (openedEvent) {
        try {
          await createIncidentNotificationIntent({
            userId: updatedWebsite.userId,
            website: updatedWebsite,
            incident: created,
            incidentEvent: openedEvent,
            type: NOTIFICATION_TYPES.INCIDENT_OPENED,
          });
        } catch (notifyErr) {
          logger.error(
            'Notifications',
            `Failed to create INCIDENT_OPENED notification intent for ${created._id}`,
            notifyErr.message
          );
        }
      }

      return { action: 'opened', incident: created.toJSON() };
    } catch (error) {
      // Partial unique index caught a simultaneous concurrent worker opening an incident
      if (error?.code === 11000) {
        const concurrentOpen = await Incident.findOne({
          websiteId: updatedWebsite._id,
          status: INCIDENT_STATUSES.OPEN,
        });
        if (concurrentOpen) {
          return updateOpenIncidentOnFailure(concurrentOpen, {
            website: updatedWebsite,
            check,
            checkedAt,
            consecutiveFailures: updatedWebsite.consecutiveFailures,
          });
        }
      }
      logger.error('Incidents', `Failed to open incident for website ${updatedWebsite._id}`, error.message);
      throw error;
    }
  }

  // CASE A: Website is UP
  const openIncident = await Incident.findOne({
    websiteId: updatedWebsite._id,
    status: INCIDENT_STATUSES.OPEN,
  });

  if (!openIncident) {
    return { action: 'none' };
  }

  // Never resolve an incident using a check older than its most recent recorded failure
  if (openIncident.lastFailureAt && checkedAt < openIncident.lastFailureAt) {
    return { action: 'ignored', reason: 'older_than_last_failure' };
  }

  if (updatedWebsite.consecutiveSuccesses < recoveryThreshold) {
    await Incident.updateOne(
      { _id: openIncident._id, status: INCIDENT_STATUSES.OPEN },
      { $inc: { totalSuccessfulChecks: 1 } }
    );

    await recordIncidentEvent({
      incidentId: openIncident._id,
      websiteId: updatedWebsite._id,
      userId: updatedWebsite.userId,
      checkId: check.id,
      eventType: INCIDENT_EVENT_TYPES.RECOVERY_DETECTED,
      message: `Recovery check ${updatedWebsite.consecutiveSuccesses}/${recoveryThreshold} succeeded (HTTP ${check.statusCode ?? 'OK'}, ${check.responseTime ?? 0} ms)`,
      metadata: {
        statusCode: check.statusCode ?? null,
        responseTime: check.responseTime ?? null,
        consecutiveSuccesses: updatedWebsite.consecutiveSuccesses,
        recoveryThreshold,
      },
    });

    return {
      action: 'recovery_pending',
      consecutiveSuccesses: updatedWebsite.consecutiveSuccesses,
      recoveryThreshold,
    };
  }

  const durationSeconds = Math.max(
    0,
    Math.round((checkedAt.getTime() - openIncident.startedAt.getTime()) / 1000)
  );

  const resolved = await Incident.findOneAndUpdate(
    { _id: openIncident._id, status: INCIDENT_STATUSES.OPEN },
    {
      $set: {
        status: INCIDENT_STATUSES.RESOLVED,
        resolvedAt: checkedAt,
        durationSeconds,
        recoveryStatusCode: check.statusCode ?? null,
        recoveryResponseTime: check.responseTime ?? null,
      },
      $inc: { totalSuccessfulChecks: 1 },
    },
    { new: true }
  );

  if (!resolved) {
    return { action: 'already_resolved' };
  }

  const resolvedEvent = await recordIncidentEvent({
    incidentId: resolved._id,
    websiteId: updatedWebsite._id,
    userId: updatedWebsite.userId,
    checkId: check.id,
    eventType: INCIDENT_EVENT_TYPES.INCIDENT_RESOLVED,
    message: `Incident resolved after ${updatedWebsite.consecutiveSuccesses} consecutive healthy checks (HTTP ${check.statusCode ?? 'OK'}, ${check.responseTime ?? 0} ms). Total downtime: ${durationSeconds}s.`,
    metadata: {
      statusCode: check.statusCode ?? null,
      responseTime: check.responseTime ?? null,
      durationSeconds,
      consecutiveSuccesses: updatedWebsite.consecutiveSuccesses,
    },
  });

  if (resolvedEvent) {
    try {
      await createIncidentNotificationIntent({
        userId: updatedWebsite.userId,
        website: updatedWebsite,
        incident: resolved,
        incidentEvent: resolvedEvent,
        type: NOTIFICATION_TYPES.INCIDENT_RESOLVED,
      });
    } catch (notifyErr) {
      logger.error(
        'Notifications',
        `Failed to create INCIDENT_RESOLVED notification intent for ${resolved._id}`,
        notifyErr.message
      );
    }
  }

  return { action: 'resolved', incident: resolved.toJSON() };
}

export async function listIncidents(userId, query) {
  const { page, limit, status, severity, websiteId, from, to, sort } = query;

  const filter = { userId };

  if (status && status !== 'all') {
    filter.status = status;
  }

  if (severity && severity !== 'all') {
    filter.severity = severity;
  }

  if (websiteId) {
    filter.websiteId = websiteId;
  }

  if (from || to) {
    filter.startedAt = {};
    if (from) filter.startedAt.$gte = new Date(from);
    if (to) filter.startedAt.$lte = new Date(to);
  }

  const sortOrder = sort === 'oldest' ? { startedAt: 1 } : { startedAt: -1 };
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Incident.find(filter)
      .populate('websiteId', 'name url currentStatus isActive')
      .sort(sortOrder)
      .skip(skip)
      .limit(limit),
    Incident.countDocuments(filter),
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

export async function listActiveIncidents(userId) {
  const items = await Incident.find({ userId, status: INCIDENT_STATUSES.OPEN })
    .populate('websiteId', 'name url currentStatus isActive')
    .sort({ startedAt: -1 });

  return items.map((doc) => doc.toJSON());
}

export async function getIncidentStats(userId) {
  const ownerObjectId = new mongoose.Types.ObjectId(userId);

  const [summary] = await Incident.aggregate([
    { $match: { userId: ownerObjectId } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        open: { $sum: { $cond: [{ $eq: ['$status', INCIDENT_STATUSES.OPEN] }, 1, 0] } },
        resolved: { $sum: { $cond: [{ $eq: ['$status', INCIDENT_STATUSES.RESOLVED] }, 1, 0] } },
        low: { $sum: { $cond: [{ $eq: ['$severity', INCIDENT_SEVERITIES.LOW] }, 1, 0] } },
        medium: { $sum: { $cond: [{ $eq: ['$severity', INCIDENT_SEVERITIES.MEDIUM] }, 1, 0] } },
        high: { $sum: { $cond: [{ $eq: ['$severity', INCIDENT_SEVERITIES.HIGH] }, 1, 0] } },
        critical: { $sum: { $cond: [{ $eq: ['$severity', INCIDENT_SEVERITIES.CRITICAL] }, 1, 0] } },
        avgDurationSeconds: {
          $avg: {
            $cond: [{ $eq: ['$status', INCIDENT_STATUSES.RESOLVED] }, '$durationSeconds', null],
          },
        },
      },
    },
  ]);

  return {
    total: summary?.total || 0,
    open: summary?.open || 0,
    resolved: summary?.resolved || 0,
    bySeverity: {
      LOW: summary?.low || 0,
      MEDIUM: summary?.medium || 0,
      HIGH: summary?.high || 0,
      CRITICAL: summary?.critical || 0,
    },
    averageDurationSeconds:
      summary?.avgDurationSeconds != null ? Math.round(summary.avgDurationSeconds) : null,
  };
}

export async function getIncidentDetails(userId, incidentId) {
  const incident = await Incident.findOne({ _id: incidentId, userId }).populate(
    'websiteId',
    'name url currentStatus isActive'
  );

  if (!incident) {
    throw new AppError('Incident not found', 404);
  }

  const websiteObjectId = incident.websiteId?._id || incident.websiteId;

  const [events, recentChecks] = await Promise.all([
    IncidentEvent.find({ incidentId: incident._id, userId }).sort({ createdAt: 1 }),
    MonitoringCheck.find({
      websiteId: websiteObjectId,
      userId,
      checkedAt: {
        $gte: new Date(incident.startedAt.getTime() - 10 * 60 * 1000),
        ...(incident.resolvedAt
          ? { $lte: new Date(incident.resolvedAt.getTime() + 10 * 60 * 1000) }
          : {}),
      },
    })
      .sort({ checkedAt: -1 })
      .limit(20),
  ]);

  return {
    incident: incident.toJSON(),
    timeline: events.map((e) => e.toJSON()),
    checks: recentChecks.map((c) => c.toJSON()),
  };
}

export async function listWebsiteIncidents(userId, websiteId, query) {
  const website = await Website.findOne({ _id: websiteId, userId }).lean();
  if (!website) {
    throw new AppError('Website not found', 404);
  }

  return listIncidents(userId, { ...query, websiteId });
}
