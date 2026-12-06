import crypto from 'node:crypto';
import {
  AdvancedMonitor,
  ADVANCED_MONITOR_TYPES,
} from '../models/advanced-monitor.model.js';
import {
  getDefaultMonitoringJobOptions,
  getMonitoringQueue,
} from '../../monitoring/queue/monitoring.queue.js';

const LEASE_DURATION_MS = 2 * 60 * 1000;

export const ADVANCED_JOB_NAMES = Object.freeze({
  CHECK_SSL_MONITOR: 'check-ssl-monitor',
  CHECK_KEYWORD_MONITOR: 'check-keyword-monitor',
  CHECK_API_MONITOR: 'check-api-monitor',
});

export function getJobNameForMonitorType(monitoringType) {
  if (monitoringType === ADVANCED_MONITOR_TYPES.SSL) return ADVANCED_JOB_NAMES.CHECK_SSL_MONITOR;
  if (monitoringType === ADVANCED_MONITOR_TYPES.KEYWORD) return ADVANCED_JOB_NAMES.CHECK_KEYWORD_MONITOR;
  return ADVANCED_JOB_NAMES.CHECK_API_MONITOR;
}

export async function claimDueAdvancedMonitor(now = new Date()) {
  const leaseId = crypto.randomUUID();
  const leaseUntil = new Date(now.getTime() + LEASE_DURATION_MS);

  return AdvancedMonitor.findOneAndUpdate(
    {
      isActive: true,
      monitoringEnabled: true,
      $or: [{ nextCheckAt: null }, { nextCheckAt: { $lte: now } }],
      $and: [
        {
          $or: [
            { monitoringLeaseUntil: null },
            { monitoringLeaseUntil: { $lte: now } },
          ],
        },
      ],
    },
    {
      $set: {
        monitoringLeaseId: leaseId,
        monitoringLeaseUntil: leaseUntil,
      },
    },
    {
      sort: { nextCheckAt: 1 },
      new: true,
    }
  );
}

export async function releaseAdvancedMonitorLease(monitorId, leaseId) {
  const filter = { _id: monitorId };
  if (leaseId) filter.monitoringLeaseId = leaseId;

  await AdvancedMonitor.updateOne(filter, {
    $set: {
      monitoringLeaseId: null,
      monitoringLeaseUntil: null,
    },
  });
}

export async function completeScheduledAdvancedMonitorCheck(
  monitorId,
  leaseId,
  monitoringInterval = 300,
  completedAt = new Date()
) {
  const nextCheckAt = new Date(
    completedAt.getTime() + Math.max(30, Number(monitoringInterval) || 300) * 1000
  );
  const filter = { _id: monitorId };
  if (leaseId) filter.monitoringLeaseId = leaseId;

  await AdvancedMonitor.updateOne(filter, {
    $set: {
      nextCheckAt,
      monitoringLeaseId: null,
      monitoringLeaseUntil: null,
    },
  });
}

export async function dispatchDueAdvancedMonitors({
  queue,
  now = new Date(),
  batchLimit = 50,
  jobOptions = {},
} = {}) {
  const targetQueue = queue || getMonitoringQueue();
  const dispatched = [];

  for (let i = 0; i < batchLimit; i += 1) {
    const monitor = await claimDueAdvancedMonitor(now);
    if (!monitor) break;

    const jobName = getJobNameForMonitorType(monitor.monitoringType);
    const jobId = `adv_${monitor.monitoringType.toLowerCase()}_${monitor._id.toString()}_${monitor.monitoringLeaseId}`;

    try {
      await targetQueue.add(
        jobName,
        {
          monitorId: monitor._id.toString(),
          monitoringType: monitor.monitoringType,
          leaseId: monitor.monitoringLeaseId,
          scheduledAt: now.toISOString(),
        },
        {
          ...getDefaultMonitoringJobOptions(jobOptions),
          jobId,
        }
      );

      dispatched.push({
        monitorId: monitor._id.toString(),
        monitoringType: monitor.monitoringType,
        jobId,
      });
    } catch (error) {
      await releaseAdvancedMonitorLease(monitor._id, monitor.monitoringLeaseId);
      throw error;
    }
  }

  return {
    dispatchedCount: dispatched.length,
    dispatched,
  };
}
