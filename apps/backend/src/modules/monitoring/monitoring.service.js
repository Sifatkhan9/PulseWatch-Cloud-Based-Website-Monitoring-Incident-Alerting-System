import mongoose from 'mongoose';
import { AppError } from '../../middleware/errorHandler.js';
import { USER_ROLES } from '../auth/models/user.model.js';
import { Website, WEBSITE_STATUSES } from '../websites/website.model.js';
import { MonitoringCheck } from './monitoring.model.js';
import { performHealthCheck } from './services/health-check.service.js';
import { getMonitoringQueue, MONITORING_QUEUE_NAME } from './queue/monitoring.queue.js';

async function getOwnedWebsiteOrThrow(userId, websiteId) {
  const website = await Website.findOne({ _id: websiteId, userId });
  if (!website) {
    throw new AppError('Website not found', 404);
  }
  return website;
}

export async function triggerManualHealthCheck(userId, websiteId, options = {}) {
  const website = await getOwnedWebsiteOrThrow(userId, websiteId);

  if (!website.isActive) {
    throw new AppError('Cannot run health check while website monitoring is paused', 400);
  }

  return performHealthCheck(website, options);
}

export async function getWebsiteCheckHistory(userId, websiteId, { page, limit }) {
  await getOwnedWebsiteOrThrow(userId, websiteId);

  const filter = { websiteId, userId };
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    MonitoringCheck.find(filter).sort({ checkedAt: -1 }).skip(skip).limit(limit),
    MonitoringCheck.countDocuments(filter),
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

export async function getLatestWebsiteCheck(userId, websiteId) {
  await getOwnedWebsiteOrThrow(userId, websiteId);

  const latest = await MonitoringCheck.findOne({ websiteId, userId }).sort({ checkedAt: -1 });
  return latest ? latest.toJSON() : null;
}

export async function getMonitoringStatusForUser(user) {
  const ownerObjectId = new mongoose.Types.ObjectId(user.id);
  const now = new Date();

  const [summary] = await Website.aggregate([
    { $match: { userId: ownerObjectId } },
    {
      $group: {
        _id: null,
        totalWebsites: { $sum: 1 },
        monitoringEnabledCount: {
          $sum: {
            $cond: [{ $and: ['$isActive', '$monitoringEnabled'] }, 1, 0],
          },
        },
        pausedCount: {
          $sum: {
            $cond: [{ $or: [{ $eq: ['$isActive', false] }, { $eq: ['$monitoringEnabled', false] }] }, 1, 0],
          },
        },
        dueCount: {
          $sum: {
            $cond: [
              {
                $and: [
                  '$isActive',
                  '$monitoringEnabled',
                  { $ne: ['$nextCheckAt', null] },
                  { $lte: ['$nextCheckAt', now] },
                ],
              },
              1,
              0,
            ],
          },
        },
        upCount: { $sum: { $cond: [{ $eq: ['$currentStatus', WEBSITE_STATUSES.UP] }, 1, 0] } },
        downCount: { $sum: { $cond: [{ $eq: ['$currentStatus', WEBSITE_STATUSES.DOWN] }, 1, 0] } },
        unknownCount: {
          $sum: { $cond: [{ $eq: ['$currentStatus', WEBSITE_STATUSES.UNKNOWN] }, 1, 0] },
        },
        lastCheckAt: { $max: '$lastCheckedAt' },
      },
    },
  ]);

  const nextScheduledDoc = await Website.findOne(
    {
      userId: ownerObjectId,
      isActive: true,
      monitoringEnabled: true,
      nextCheckAt: { $ne: null },
    },
    { nextCheckAt: 1 }
  )
    .sort({ nextCheckAt: 1 })
    .lean();

  const statusPayload = {
    totalWebsites: summary?.totalWebsites || 0,
    monitoringEnabledCount: summary?.monitoringEnabledCount || 0,
    pausedCount: summary?.pausedCount || 0,
    dueCount: summary?.dueCount || 0,
    upCount: summary?.upCount || 0,
    downCount: summary?.downCount || 0,
    unknownCount: summary?.unknownCount || 0,
    lastCheckAt: summary?.lastCheckAt || null,
    nextScheduledCheckAt: nextScheduledDoc?.nextCheckAt || null,
  };

  // Expose sanitized BullMQ queue metrics only to authorized admin users
  if (user.role === USER_ROLES.ADMIN) {
    try {
      const queue = getMonitoringQueue();
      const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
      statusPayload.queue = {
        name: MONITORING_QUEUE_NAME,
        ...counts,
      };
    } catch {
      statusPayload.queue = {
        name: MONITORING_QUEUE_NAME,
        unavailable: true,
      };
    }
  }

  return statusPayload;
}
