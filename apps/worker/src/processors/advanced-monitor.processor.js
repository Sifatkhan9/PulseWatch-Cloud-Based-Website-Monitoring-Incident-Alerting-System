import {
  AdvancedMonitor,
  ADVANCED_MONITOR_TYPES,
} from '../../../backend/src/modules/advanced-monitoring/models/advanced-monitor.model.js';
import { performAdvancedCheck } from '../../../backend/src/modules/advanced-monitoring/services/advanced-check-runner.service.js';
import {
  completeScheduledAdvancedMonitorCheck,
  releaseAdvancedMonitorLease,
} from '../../../backend/src/modules/advanced-monitoring/services/advanced-dispatcher.service.js';

async function executeAdvancedMonitorJob(job, expectedType, deps = {}) {
  const { monitorId, leaseId } = job.data || {};
  const checkFn = deps.performAdvancedCheck || performAdvancedCheck;

  if (!monitorId) {
    return { skipped: true, reason: 'Missing monitorId in job payload' };
  }

  const monitor = await AdvancedMonitor.findById(monitorId);
  if (!monitor) {
    return { skipped: true, reason: 'Monitor no longer exists' };
  }

  if (expectedType && monitor.monitoringType !== expectedType) {
    await releaseAdvancedMonitorLease(monitor._id, leaseId);
    return { skipped: true, reason: `Monitor type mismatch (expected ${expectedType})` };
  }

  if (!monitor.isActive || !monitor.monitoringEnabled) {
    await releaseAdvancedMonitorLease(monitor._id, leaseId);
    return { skipped: true, reason: 'Monitor is paused or disabled' };
  }

  if (leaseId && monitor.monitoringLeaseId && monitor.monitoringLeaseId !== leaseId) {
    return { skipped: true, reason: 'Job lease is stale or superseded' };
  }

  // A validation failure (e.g., expired cert, missing keyword, failed JSON assertion)
  // is a valid completed monitoring result and must NOT fail the BullMQ job.
  const result = await checkFn(monitor, {
    jobId: job.id ? String(job.id) : undefined,
    ...(deps.advancedCheckOptions || {}),
  });

  await completeScheduledAdvancedMonitorCheck(
    monitor._id,
    leaseId || monitor.monitoringLeaseId,
    monitor.monitoringInterval,
    new Date()
  );

  return result;
}

export function processSslMonitorJob(job, deps = {}) {
  return executeAdvancedMonitorJob(job, ADVANCED_MONITOR_TYPES.SSL, deps);
}

export function processKeywordMonitorJob(job, deps = {}) {
  return executeAdvancedMonitorJob(job, ADVANCED_MONITOR_TYPES.KEYWORD, deps);
}

export function processApiMonitorJob(job, deps = {}) {
  return executeAdvancedMonitorJob(job, ADVANCED_MONITOR_TYPES.API, deps);
}
