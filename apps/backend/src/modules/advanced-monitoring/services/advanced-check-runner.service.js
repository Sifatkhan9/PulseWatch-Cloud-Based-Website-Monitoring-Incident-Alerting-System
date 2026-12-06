import { env } from '../../../config/env.js';
import { logger } from '../../../utils/logger.js';
import {
  Incident,
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
} from '../../incidents/incident.model.js';
import { IncidentEvent, INCIDENT_EVENT_TYPES } from '../../incidents/incident-event.model.js';
import { createAdvancedMonitorNotificationIntent } from '../../notifications/notification.service.js';
import { NOTIFICATION_TYPES } from '../../notifications/notification.model.js';
import {
  AdvancedMonitor,
  ADVANCED_MONITOR_STATUSES,
  ADVANCED_MONITOR_TYPES,
} from '../models/advanced-monitor.model.js';
import { AdvancedMonitoringCheck, ADVANCED_ERROR_TYPES } from '../models/advanced-check.model.js';
import { performSslCheck } from './ssl-monitor.service.js';
import { performKeywordCheck } from './keyword-monitor.service.js';
import { performApiCheck } from './api-monitor.service.js';

function determineCategoryAndNotification(monitor, checkResult) {
  if (monitor.monitoringType === ADVANCED_MONITOR_TYPES.SSL) {
    if (checkResult.status === ADVANCED_MONITOR_STATUSES.WARNING) {
      return {
        category: INCIDENT_CATEGORIES.SSL_EXPIRY_WARNING,
        severity:
          checkResult.daysRemaining != null && checkResult.daysRemaining <= 7
            ? INCIDENT_SEVERITIES.HIGH
            : INCIDENT_SEVERITIES.MEDIUM,
        notificationType: NOTIFICATION_TYPES.SSL_EXPIRY_WARNING,
        title: `SSL Certificate Expiring Soon: ${monitor.name}`,
      };
    }
    return {
      category: INCIDENT_CATEGORIES.SSL_FAILURE,
      severity: INCIDENT_SEVERITIES.CRITICAL,
      notificationType: NOTIFICATION_TYPES.SSL_EXPIRED,
      title:
        checkResult.errorType === ADVANCED_ERROR_TYPES.CERT_EXPIRED
          ? `SSL Certificate Expired: ${monitor.name}`
          : `SSL Verification Failed: ${monitor.name}`,
    };
  }

  if (monitor.monitoringType === ADVANCED_MONITOR_TYPES.KEYWORD) {
    return {
      category: INCIDENT_CATEGORIES.KEYWORD_FAILURE,
      severity: INCIDENT_SEVERITIES.HIGH,
      notificationType: NOTIFICATION_TYPES.KEYWORD_FAILURE,
      title: `Keyword Check Failed: ${monitor.name}`,
    };
  }

  return {
    category: INCIDENT_CATEGORIES.API_FAILURE,
    severity:
      checkResult.errorType === ADVANCED_ERROR_TYPES.RESPONSE_TIME_EXCEEDED
        ? INCIDENT_SEVERITIES.MEDIUM
        : INCIDENT_SEVERITIES.HIGH,
    notificationType: NOTIFICATION_TYPES.API_FAILURE,
    title: `API Monitor Failed: ${monitor.name}`,
  };
}

async function recordMonitorIncidentEvent({
  incidentId,
  monitor,
  checkId,
  eventType,
  message,
  metadata = {},
}) {
  try {
    return await IncidentEvent.create({
      incidentId,
      websiteId: monitor.websiteId || null,
      monitorId: monitor._id,
      userId: monitor.userId,
      checkId: checkId || null,
      eventType,
      message: String(message || 'Advanced monitoring event').slice(0, 500),
      metadata,
    });
  } catch (error) {
    if (error?.code === 11000) return null;
    throw error;
  }
}

async function resolveOpenMonitorIncidents({
  monitor,
  categories,
  checkRecord,
  checkedAt,
  skipImmediatePublish = false,
}) {
  const openIncidents = await Incident.find({
    monitorId: monitor._id,
    status: INCIDENT_STATUSES.OPEN,
    ...(categories ? { incidentCategory: { $in: categories } } : {}),
  });

  const resolvedIds = [];
  for (const incident of openIncidents) {
    const durationSeconds = Math.max(
      0,
      Math.round((checkedAt.getTime() - new Date(incident.startedAt).getTime()) / 1000)
    );

    const updated = await Incident.findOneAndUpdate(
      { _id: incident._id, status: INCIDENT_STATUSES.OPEN },
      {
        $set: {
          status: INCIDENT_STATUSES.RESOLVED,
          resolvedAt: checkedAt,
          durationSeconds,
          recoveryResponseTime: checkRecord.responseTime ?? null,
        },
        $inc: { totalSuccessfulChecks: 1 },
      },
      { new: true }
    );

    if (!updated) continue;
    resolvedIds.push(updated._id.toString());

    const event = await recordMonitorIncidentEvent({
      incidentId: updated._id,
      monitor,
      checkId: checkRecord._id,
      eventType: INCIDENT_EVENT_TYPES.INCIDENT_RESOLVED,
      message: `${monitor.monitoringType} monitor "${monitor.name}" recovered`,
      metadata: { monitoringType: monitor.monitoringType, durationSeconds },
    });

    await createAdvancedMonitorNotificationIntent({
      userId: monitor.userId,
      monitor,
      incident: updated,
      incidentEvent: event,
      type: NOTIFICATION_TYPES.MONITOR_RECOVERY,
      failureReason: `${monitor.monitoringType} check is now healthy`,
      severity: updated.severity,
      skipImmediatePublish,
    });
  }

  return resolvedIds;
}

export async function evaluateAdvancedCheckForIncidents({
  monitor,
  checkRecord,
  checkResult,
  failureThreshold = env.INCIDENT_FAILURE_THRESHOLD,
  recoveryThreshold = env.INCIDENT_RECOVERY_THRESHOLD,
  skipImmediatePublish = false,
}) {
  const checkedAt = checkRecord.checkedAt instanceof Date ? checkRecord.checkedAt : new Date(checkRecord.checkedAt);
  const isHealthy = checkResult.status === ADVANCED_MONITOR_STATUSES.HEALTHY;
  const isWarning = checkResult.status === ADVANCED_MONITOR_STATUSES.WARNING;
  const isFailed = checkResult.status === ADVANCED_MONITOR_STATUSES.FAILED;

  // SSL expiry warning uses threshold=1 if alertOnWarning is enabled so warnings surface promptly
  const effectiveFailureThreshold = isWarning ? 1 : Math.max(1, Number(failureThreshold) || 2);
  const effectiveRecoveryThreshold = Math.max(1, Number(recoveryThreshold) || 2);

  const streakUpdate = isHealthy
    ? {
        $inc: { consecutiveSuccesses: 1 },
        $set: { consecutiveFailures: 0, lastIncidentProcessedAt: checkedAt },
      }
    : {
        $inc: { consecutiveFailures: 1 },
        $set: { consecutiveSuccesses: 0, lastIncidentProcessedAt: checkedAt },
      };

  const updatedMonitor = await AdvancedMonitor.findOneAndUpdate(
    {
      _id: monitor._id,
      isActive: true,
      $or: [
        { lastIncidentProcessedAt: null },
        { lastIncidentProcessedAt: { $lte: checkedAt } },
      ],
    },
    streakUpdate,
    { new: true }
  );

  if (!updatedMonitor) {
    return { action: 'ignored', reason: 'paused_or_stale' };
  }

  if (isHealthy) {
    if (updatedMonitor.consecutiveSuccesses >= effectiveRecoveryThreshold) {
      const resolvedIds = await resolveOpenMonitorIncidents({
        monitor: updatedMonitor,
        checkRecord,
        checkedAt,
        skipImmediatePublish,
      });
      return {
        action: resolvedIds.length > 0 ? 'resolved' : 'healthy',
        resolvedIncidentIds: resolvedIds,
      };
    }
    return { action: 'recovering' };
  }

  if (isWarning && updatedMonitor.sslConfig?.alertOnWarning === false) {
    return { action: 'warning_suppressed' };
  }

  const { category, severity, notificationType, title } = determineCategoryAndNotification(
    updatedMonitor,
    checkResult
  );

  // If SSL escalated from WARNING to FAILED, resolve the warning incident so the failure incident stands cleanly
  if (
    isFailed &&
    updatedMonitor.monitoringType === ADVANCED_MONITOR_TYPES.SSL
  ) {
    await resolveOpenMonitorIncidents({
      monitor: updatedMonitor,
      categories: [INCIDENT_CATEGORIES.SSL_EXPIRY_WARNING],
      checkRecord,
      checkedAt,
      skipImmediatePublish: true,
    });
  }

  const existingOpen = await Incident.findOne({
    monitorId: updatedMonitor._id,
    incidentCategory: category,
    status: INCIDENT_STATUSES.OPEN,
  });

  if (existingOpen) {
    const updatedIncident = await Incident.findOneAndUpdate(
      { _id: existingOpen._id, status: INCIDENT_STATUSES.OPEN },
      {
        $inc: { totalFailedChecks: 1 },
        $set: {
          lastFailureAt: checkedAt,
          failureType: checkResult.errorType || existingOpen.failureType,
          failureMessage: checkResult.errorMessage || existingOpen.failureMessage,
        },
      },
      { new: true }
    );

    if (updatedIncident) {
      await recordMonitorIncidentEvent({
        incidentId: updatedIncident._id,
        monitor: updatedMonitor,
        checkId: checkRecord._id,
        eventType: INCIDENT_EVENT_TYPES.FAILURE_CONTINUED,
        message: checkResult.errorMessage || `${updatedMonitor.monitoringType} check still failing`,
        metadata: { errorType: checkResult.errorType },
      });
    }
    return { action: 'updated', incidentId: existingOpen._id.toString() };
  }

  if (updatedMonitor.consecutiveFailures < effectiveFailureThreshold) {
    return { action: 'threshold_pending', consecutiveFailures: updatedMonitor.consecutiveFailures };
  }

  let createdIncident;
  try {
    createdIncident = await Incident.create({
      websiteId: updatedMonitor.websiteId || null,
      monitorId: updatedMonitor._id,
      monitoringType: updatedMonitor.monitoringType,
      incidentCategory: category,
      userId: updatedMonitor.userId,
      title,
      description:
        checkResult.errorMessage ||
        `${updatedMonitor.monitoringType} monitor "${updatedMonitor.name}" failed validation.`,
      status: INCIDENT_STATUSES.OPEN,
      severity,
      startedAt: checkedAt,
      lastFailureAt: checkedAt,
      failureType: checkResult.errorType || null,
      failureMessage: checkResult.errorMessage || null,
      initialStatusCode: checkResult.statusCode ?? null,
      totalFailedChecks: updatedMonitor.consecutiveFailures,
      totalSuccessfulChecks: 0,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return { action: 'duplicate_prevented' };
    }
    throw error;
  }

  const openEvent = await recordMonitorIncidentEvent({
    incidentId: createdIncident._id,
    monitor: updatedMonitor,
    checkId: checkRecord._id,
    eventType: INCIDENT_EVENT_TYPES.INCIDENT_OPENED,
    message: createdIncident.description,
    metadata: {
      monitoringType: updatedMonitor.monitoringType,
      category,
      errorType: checkResult.errorType,
    },
  });

  await createAdvancedMonitorNotificationIntent({
    userId: updatedMonitor.userId,
    monitor: updatedMonitor,
    incident: createdIncident,
    incidentEvent: openEvent,
    type: notificationType,
    failureReason: createdIncident.description,
    severity,
    skipImmediatePublish,
  });

  return { action: 'opened', incidentId: createdIncident._id.toString() };
}

/**
 * Unified runner for SSL, Keyword, and API checks (used by both manual API triggers and BullMQ workers).
 */
export async function performAdvancedCheck(monitor, options = {}) {
  if (!monitor || !monitor._id || !monitor.userId) {
    throw new Error('A valid AdvancedMonitor document is required');
  }

  if (!monitor.isActive || monitor.monitoringEnabled === false) {
    return {
      skipped: true,
      reason: 'Monitor is paused or disabled',
      status: ADVANCED_MONITOR_STATUSES.UNKNOWN,
    };
  }

  const jobId = options.jobId ? String(options.jobId) : null;
  if (jobId) {
    const existing = await AdvancedMonitoringCheck.findOne({ jobId });
    if (existing) {
      return {
        ...existing.toJSON(),
        duplicate: true,
      };
    }
  }

  let checkResult;
  let resultData = {};
  let summary = {};

  if (monitor.monitoringType === ADVANCED_MONITOR_TYPES.SSL) {
    checkResult = await performSslCheck(
      {
        targetUrl: monitor.targetUrl,
        timeout: monitor.timeout,
        warningThresholdsDays: monitor.sslConfig?.warningThresholdsDays || [30, 14, 7],
      },
      options
    );
    resultData = {
      hostname: checkResult.hostname,
      issuer: checkResult.issuer,
      validFrom: checkResult.validFrom,
      validTo: checkResult.validTo,
      daysRemaining: checkResult.daysRemaining,
      warningThresholdTriggered: checkResult.warningThresholdTriggered,
    };
    summary = { ...resultData };
  } else if (monitor.monitoringType === ADVANCED_MONITOR_TYPES.KEYWORD) {
    checkResult = await performKeywordCheck(
      {
        targetUrl: monitor.targetUrl,
        timeout: monitor.timeout,
        keyword: monitor.keywordConfig?.keyword,
        condition: monitor.keywordConfig?.condition,
        matchMode: monitor.keywordConfig?.matchMode,
        caseSensitive: monitor.keywordConfig?.caseSensitive,
        maxResponseSizeBytes: monitor.keywordConfig?.maxResponseSizeBytes,
      },
      options
    );
    resultData = {
      statusCode: checkResult.statusCode,
      keywordFound: checkResult.keywordFound,
      condition: checkResult.condition,
      matchMode: checkResult.matchMode,
      caseSensitive: checkResult.caseSensitive,
      bytesRead: checkResult.bytesRead,
    };
    summary = { ...resultData };
  } else if (monitor.monitoringType === ADVANCED_MONITOR_TYPES.API) {
    checkResult = await performApiCheck(
      {
        targetUrl: monitor.targetUrl,
        timeout: monitor.timeout,
        apiConfig: monitor.apiConfig || {},
      },
      options
    );
    resultData = {
      statusCode: checkResult.statusCode,
      contentType: checkResult.contentType,
      validationResults: checkResult.validationResults,
    };
    summary = {
      statusCode: checkResult.statusCode,
      contentType: checkResult.contentType,
      passedAssertions: (checkResult.validationResults || []).filter((r) => r.passed).length,
      totalAssertions: (checkResult.validationResults || []).length,
    };
  } else {
    throw new Error(`Unsupported monitoringType: ${monitor.monitoringType}`);
  }

  let checkRecord;
  try {
    checkRecord = await AdvancedMonitoringCheck.create({
      configurationId: monitor._id,
      websiteId: monitor.websiteId || null,
      userId: monitor.userId,
      monitoringType: monitor.monitoringType,
      status: checkResult.status,
      checkedAt: checkResult.checkedAt,
      responseTime: checkResult.responseTime ?? 0,
      resultData,
      errorType: checkResult.errorType || null,
      errorMessage: checkResult.errorMessage || null,
      jobId,
    });
  } catch (error) {
    if (jobId && error?.code === 11000) {
      const existing = await AdvancedMonitoringCheck.findOne({ jobId });
      if (existing) {
        return { ...existing.toJSON(), duplicate: true };
      }
    }
    throw error;
  }

  await AdvancedMonitor.findOneAndUpdate(
    {
      _id: monitor._id,
      isActive: true,
      $or: [
        { lastCheckedAt: null },
        { lastCheckedAt: { $lte: checkResult.checkedAt } },
      ],
    },
    {
      $set: {
        currentStatus: checkResult.status,
        lastCheckedAt: checkResult.checkedAt,
        lastResponseTime: checkResult.responseTime ?? 0,
        lastError: checkResult.errorMessage || null,
        lastResultSummary: summary,
      },
    }
  );

  let incidentAction = 'none';
  try {
    const evalRes = await evaluateAdvancedCheckForIncidents({
      monitor,
      checkRecord,
      checkResult,
      ...(options.incidentThresholds || {}),
      skipImmediatePublish: Boolean(options.skipImmediatePublish),
    });
    incidentAction = evalRes?.action || 'none';
  } catch (err) {
    logger.error('AdvancedMonitoring', `Incident evaluation error for monitor ${monitor._id}`, err.message);
  }

  return {
    ...checkRecord.toJSON(),
    incidentAction,
  };
}
