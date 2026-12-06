import crypto from 'node:crypto';
import { Website } from '../../websites/website.model.js';
import {
  getDefaultMonitoringJobOptions,
  MONITORING_JOB_NAMES,
} from '../queue/monitoring.queue.js';

const DEFAULT_LEASE_DURATION_MS = 120 * 1000; // 2 minutes max claim lease
const DEFAULT_BATCH_LIMIT = 50;

export function computeNextCheckAt(intervalSeconds, baseDate = new Date()) {
  const safeInterval = Math.max(30, Number(intervalSeconds) || 60);
  return new Date(baseDate.getTime() + safeInterval * 1000);
}

/**
 * Atomically claims one due active website using a MongoDB lease so multiple
 * concurrent dispatchers or worker instances cannot enqueue duplicate checks.
 */
export async function claimNextDueWebsite(
  now = new Date(),
  leaseDurationMs = DEFAULT_LEASE_DURATION_MS
) {
  const leaseId = crypto.randomUUID();
  const leaseUntil = new Date(now.getTime() + leaseDurationMs);

  const claimed = await Website.findOneAndUpdate(
    {
      isActive: true,
      monitoringEnabled: true,
      nextCheckAt: { $ne: null, $lte: now },
      $or: [
        { monitoringLeaseUntil: null },
        { monitoringLeaseUntil: { $lte: now } },
      ],
    },
    {
      $set: {
        monitoringLeaseId: leaseId,
        monitoringLeaseUntil: leaseUntil,
        lastScheduledAt: now,
      },
    },
    {
      sort: { nextCheckAt: 1 },
      new: true,
    }
  );

  return claimed ? { website: claimed, leaseId, leaseUntil } : null;
}

export async function releaseWebsiteLease(websiteId, leaseId = null) {
  const filter = leaseId
    ? { _id: websiteId, monitoringLeaseId: leaseId }
    : { _id: websiteId };

  await Website.updateOne(filter, {
    $set: {
      monitoringLeaseId: null,
      monitoringLeaseUntil: null,
    },
  });
}

export async function completeScheduledWebsiteCheck(
  websiteId,
  leaseId,
  monitoringIntervalSeconds,
  completedAt = new Date()
) {
  const nextCheckAt = computeNextCheckAt(monitoringIntervalSeconds, completedAt);

  // Only advance nextCheckAt if website is still active & enabled and owns this lease
  const updated = await Website.findOneAndUpdate(
    {
      _id: websiteId,
      isActive: true,
      monitoringEnabled: true,
      monitoringLeaseId: leaseId,
    },
    {
      $set: {
        nextCheckAt,
        monitoringLeaseId: null,
        monitoringLeaseUntil: null,
      },
    },
    { new: true }
  );

  if (!updated) {
    // Release lease cleanly if the website was paused or reassigned while running
    await releaseWebsiteLease(websiteId, leaseId);
  }

  return updated;
}

export async function dispatchDueWebsites({
  queue,
  batchLimit = DEFAULT_BATCH_LIMIT,
  leaseDurationMs = DEFAULT_LEASE_DURATION_MS,
  now = new Date(),
  jobOptions = {},
} = {}) {
  if (!queue) {
    throw new Error('A BullMQ queue instance is required to dispatch due websites');
  }

  const dispatched = [];

  for (let i = 0; i < batchLimit; i += 1) {
    const claim = await claimNextDueWebsite(now, leaseDurationMs);
    if (!claim) break;

    const { website, leaseId } = claim;
    const websiteId = website._id.toString();
    const jobId = `check_${websiteId}_${leaseId}`;

    try {
      await queue.add(
        MONITORING_JOB_NAMES.CHECK_WEBSITE,
        {
          websiteId,
          scheduledAt: now.toISOString(),
          leaseId,
        },
        {
          ...getDefaultMonitoringJobOptions(jobOptions),
          jobId,
        }
      );

      dispatched.push({ websiteId, jobId, leaseId });
    } catch (error) {
      // Roll back the MongoDB lease immediately if enqueueing to Redis fails
      await releaseWebsiteLease(website._id, leaseId);
      throw error;
    }
  }

  return {
    dispatchedCount: dispatched.length,
    dispatched,
  };
}
