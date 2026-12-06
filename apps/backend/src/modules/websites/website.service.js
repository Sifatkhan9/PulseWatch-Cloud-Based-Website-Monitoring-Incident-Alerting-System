import mongoose from 'mongoose';
import { AppError } from '../../middleware/errorHandler.js';
import { Website, WEBSITE_STATUSES } from './website.model.js';
import { computeNextCheckAt } from '../monitoring/services/dispatcher.service.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function createWebsite(userId, payload) {
  const { name, url: validatedUrl, monitoringInterval, timeout, checkType, expectedStatusCodes } =
    payload;

  const existing = await Website.findOne({
    userId,
    normalizedUrl: validatedUrl.normalizedUrl,
  }).lean();

  if (existing) {
    throw new AppError('You are already monitoring this URL', 409);
  }

  try {
    const website = await Website.create({
      userId,
      name,
      url: validatedUrl.url,
      normalizedUrl: validatedUrl.normalizedUrl,
      monitoringInterval,
      timeout,
      checkType,
      expectedStatusCodes,
      isActive: true,
      monitoringEnabled: true,
      currentStatus: WEBSITE_STATUSES.UNKNOWN,
      lastCheckedAt: null,
      nextCheckAt: new Date(),
      lastScheduledAt: null,
      monitoringLeaseUntil: null,
      monitoringLeaseId: null,
    });

    return website.toJSON();
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('You are already monitoring this URL', 409);
    }
    throw error;
  }
}

export async function listWebsites(userId, query) {
  const { page, limit, search, active, status, sort } = query;

  const filter = { userId };

  if (active === 'active') {
    filter.isActive = true;
  } else if (active === 'paused') {
    filter.isActive = false;
  }

  if (status && status !== 'all') {
    filter.currentStatus = status;
  }

  if (search) {
    const safePattern = escapeRegex(search);
    filter.$or = [
      { name: { $regex: safePattern, $options: 'i' } },
      { url: { $regex: safePattern, $options: 'i' } },
    ];
  }

  const sortOrder = sort === 'oldest' ? { createdAt: 1 } : { createdAt: -1 };
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Website.find(filter).sort(sortOrder).skip(skip).limit(limit),
    Website.countDocuments(filter),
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

export async function getWebsiteById(userId, websiteId) {
  const website = await Website.findOne({ _id: websiteId, userId });
  if (!website) {
    throw new AppError('Website not found', 404);
  }
  return website.toJSON();
}

export async function updateWebsite(userId, websiteId, payload) {
  const website = await Website.findOne({ _id: websiteId, userId });
  if (!website) {
    throw new AppError('Website not found', 404);
  }

  if (payload.name !== undefined) {
    website.name = payload.name;
  }

  if (payload.url !== undefined) {
    const nextNormalized = payload.url.normalizedUrl;
    if (nextNormalized !== website.normalizedUrl) {
      const duplicate = await Website.findOne({
        userId,
        normalizedUrl: nextNormalized,
        _id: { $ne: website._id },
      }).lean();

      if (duplicate) {
        throw new AppError('You are already monitoring this URL', 409);
      }

      website.url = payload.url.url;
      website.normalizedUrl = nextNormalized;
    }
  }

  if (payload.monitoringInterval !== undefined) {
    const intervalChanged = payload.monitoringInterval !== website.monitoringInterval;
    website.monitoringInterval = payload.monitoringInterval;
    if (intervalChanged && website.isActive && website.monitoringEnabled) {
      const baseTime = website.lastCheckedAt || new Date();
      website.nextCheckAt = computeNextCheckAt(payload.monitoringInterval, baseTime);
    }
  }

  if (payload.timeout !== undefined) {
    website.timeout = payload.timeout;
  }

  if (payload.checkType !== undefined) {
    website.checkType = payload.checkType;
  }

  if (payload.expectedStatusCodes !== undefined) {
    website.expectedStatusCodes = payload.expectedStatusCodes;
  }

  try {
    await website.save();
    return website.toJSON();
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('You are already monitoring this URL', 409);
    }
    throw error;
  }
}

export async function setWebsiteActiveState(userId, websiteId, isActive) {
  const update = isActive
    ? {
        isActive: true,
        monitoringEnabled: true,
        nextCheckAt: new Date(),
        monitoringLeaseUntil: null,
        monitoringLeaseId: null,
      }
    : {
        isActive: false,
        monitoringEnabled: false,
        currentStatus: WEBSITE_STATUSES.UNKNOWN,
        nextCheckAt: null,
        monitoringLeaseUntil: null,
        monitoringLeaseId: null,
      };

  const website = await Website.findOneAndUpdate(
    { _id: websiteId, userId },
    { $set: update },
    { new: true }
  );

  if (!website) {
    throw new AppError('Website not found', 404);
  }

  return website.toJSON();
}

export async function deleteWebsite(userId, websiteId) {
  const deleted = await Website.findOneAndDelete({ _id: websiteId, userId });
  if (!deleted) {
    throw new AppError('Website not found', 404);
  }
  return { id: deleted._id.toString() };
}

export async function getWebsiteStats(userId) {
  const ownerObjectId = new mongoose.Types.ObjectId(userId);

  const [result] = await Website.aggregate([
    { $match: { userId: ownerObjectId } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        active: { $sum: { $cond: ['$isActive', 1, 0] } },
        paused: { $sum: { $cond: ['$isActive', 0, 1] } },
        up: { $sum: { $cond: [{ $eq: ['$currentStatus', WEBSITE_STATUSES.UP] }, 1, 0] } },
        down: { $sum: { $cond: [{ $eq: ['$currentStatus', WEBSITE_STATUSES.DOWN] }, 1, 0] } },
        unknown: {
          $sum: { $cond: [{ $eq: ['$currentStatus', WEBSITE_STATUSES.UNKNOWN] }, 1, 0] },
        },
      },
    },
  ]);

  return {
    total: result?.total || 0,
    active: result?.active || 0,
    paused: result?.paused || 0,
    up: result?.up || 0,
    down: result?.down || 0,
    unknown: result?.unknown || 0,
  };
}
