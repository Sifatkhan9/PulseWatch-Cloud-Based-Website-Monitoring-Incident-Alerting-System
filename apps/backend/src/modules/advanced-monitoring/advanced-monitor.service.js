import { AppError } from '../../middleware/errorHandler.js';
import { Website } from '../websites/website.model.js';
import {
  AdvancedMonitor,
  ADVANCED_MONITOR_STATUSES,
  ADVANCED_MONITOR_TYPES,
} from './models/advanced-monitor.model.js';
import { AdvancedMonitoringCheck } from './models/advanced-check.model.js';
import { encryptSecret, isSensitiveHeaderName } from './utils/crypto.util.js';
import { performAdvancedCheck } from './services/advanced-check-runner.service.js';

async function assertOwnedWebsiteIfProvided(userId, websiteId) {
  if (!websiteId) return null;
  const site = await Website.findOne({ _id: websiteId, userId }).select('_id');
  if (!site) {
    throw new AppError('Referenced website not found', 404);
  }
  return site._id;
}

function buildEncryptedHeaders(inputHeaders = [], existingHeaders = []) {
  const existingMap = new Map(
    (existingHeaders || []).map((h) => [String(h.name || '').toLowerCase(), h])
  );

  return inputHeaders.map((h) => {
    const name = String(h.name).trim();
    const shouldBeSecret = Boolean(h.isSecret || isSensitiveHeaderName(name));
    const existing = existingMap.get(name.toLowerCase());

    if (h.keepExisting && existing) {
      return {
        name,
        value: existing.value ?? null,
        encryptedValue: existing.encryptedValue ?? null,
        isSecret: Boolean(existing.isSecret || existing.encryptedValue || shouldBeSecret),
      };
    }

    const rawValue = h.value !== undefined && h.value !== null ? String(h.value) : '';
    if (shouldBeSecret) {
      return {
        name,
        value: null,
        encryptedValue: rawValue ? encryptSecret(rawValue) : existing?.encryptedValue || null,
        isSecret: true,
      };
    }

    return {
      name,
      value: rawValue,
      encryptedValue: null,
      isSecret: false,
    };
  });
}

export async function createAdvancedMonitor(userId, monitoringType, payload) {
  const ownedWebsiteId = await assertOwnedWebsiteIfProvided(userId, payload.websiteId);

  const doc = {
    userId,
    websiteId: ownedWebsiteId,
    name: payload.name,
    monitoringType,
    targetUrl: payload.targetUrl,
    monitoringInterval: payload.monitoringInterval,
    timeout: payload.timeout,
    isActive: payload.isActive ?? true,
    monitoringEnabled: payload.isActive ?? true,
    currentStatus: ADVANCED_MONITOR_STATUSES.UNKNOWN,
    nextCheckAt: new Date(),
  };

  if (monitoringType === ADVANCED_MONITOR_TYPES.SSL) {
    doc.sslConfig = {
      warningThresholdsDays: payload.warningThresholdsDays || [30, 14, 7],
      alertOnWarning: payload.alertOnWarning ?? true,
      checkHostname: true,
    };
  } else if (monitoringType === ADVANCED_MONITOR_TYPES.KEYWORD) {
    doc.keywordConfig = {
      keyword: payload.keyword,
      condition: payload.condition,
      matchMode: payload.matchMode,
      caseSensitive: payload.caseSensitive ?? false,
      maxResponseSizeBytes: payload.maxResponseSizeBytes,
    };
  } else if (monitoringType === ADVANCED_MONITOR_TYPES.API) {
    const hasBody = Boolean(payload.requestBody && payload.requestBody.length > 0);
    doc.apiConfig = {
      method: payload.method,
      expectedStatusCodes: payload.expectedStatusCodes,
      headers: buildEncryptedHeaders(payload.headers || []),
      encryptedRequestBody: hasBody ? encryptSecret(payload.requestBody) : null,
      hasRequestBody: hasBody,
      contentType: payload.contentType || 'application/json',
      expectedContentType: payload.expectedContentType || null,
      responseTimeThresholdMs: payload.responseTimeThresholdMs ?? null,
      assertions: payload.assertions || [],
    };
  }

  const created = await AdvancedMonitor.create(doc);
  return created.toJSON();
}

export async function listAdvancedMonitors(userId, monitoringType) {
  const items = await AdvancedMonitor.find({ userId, monitoringType }).sort({ createdAt: -1 });
  return items.map((doc) => doc.toJSON());
}

export async function getAdvancedMonitorById(userId, monitoringType, monitorId) {
  const monitor = await AdvancedMonitor.findOne({ _id: monitorId, userId, monitoringType });
  if (!monitor) {
    throw new AppError(`${monitoringType} monitor not found`, 404);
  }
  return monitor.toJSON();
}

export async function updateAdvancedMonitor(userId, monitoringType, monitorId, payload) {
  const monitor = await AdvancedMonitor.findOne({ _id: monitorId, userId, monitoringType });
  if (!monitor) {
    throw new AppError(`${monitoringType} monitor not found`, 404);
  }

  if (payload.websiteId !== undefined) {
    monitor.websiteId = await assertOwnedWebsiteIfProvided(userId, payload.websiteId);
  }
  if (payload.name !== undefined) monitor.name = payload.name;
  if (payload.targetUrl !== undefined) monitor.targetUrl = payload.targetUrl;
  if (payload.monitoringInterval !== undefined) monitor.monitoringInterval = payload.monitoringInterval;
  if (payload.timeout !== undefined) monitor.timeout = payload.timeout;
  if (payload.isActive !== undefined) {
    monitor.isActive = payload.isActive;
    monitor.monitoringEnabled = payload.isActive;
    if (payload.isActive) {
      monitor.nextCheckAt = new Date();
    }
  }

  if (monitoringType === ADVANCED_MONITOR_TYPES.SSL) {
    monitor.sslConfig = monitor.sslConfig || {};
    if (payload.warningThresholdsDays !== undefined) {
      monitor.sslConfig.warningThresholdsDays = payload.warningThresholdsDays;
    }
    if (payload.alertOnWarning !== undefined) {
      monitor.sslConfig.alertOnWarning = payload.alertOnWarning;
    }
  } else if (monitoringType === ADVANCED_MONITOR_TYPES.KEYWORD) {
    monitor.keywordConfig = monitor.keywordConfig || {};
    if (payload.keyword !== undefined) monitor.keywordConfig.keyword = payload.keyword;
    if (payload.condition !== undefined) monitor.keywordConfig.condition = payload.condition;
    if (payload.matchMode !== undefined) monitor.keywordConfig.matchMode = payload.matchMode;
    if (payload.caseSensitive !== undefined) monitor.keywordConfig.caseSensitive = payload.caseSensitive;
    if (payload.maxResponseSizeBytes !== undefined) {
      monitor.keywordConfig.maxResponseSizeBytes = payload.maxResponseSizeBytes;
    }
  } else if (monitoringType === ADVANCED_MONITOR_TYPES.API) {
    monitor.apiConfig = monitor.apiConfig || {};
    if (payload.method !== undefined) monitor.apiConfig.method = payload.method;
    if (payload.expectedStatusCodes !== undefined) {
      monitor.apiConfig.expectedStatusCodes = payload.expectedStatusCodes;
    }
    if (payload.headers !== undefined) {
      monitor.apiConfig.headers = buildEncryptedHeaders(
        payload.headers,
        monitor.apiConfig.headers || []
      );
    }
    if (payload.clearRequestBody) {
      monitor.apiConfig.encryptedRequestBody = null;
      monitor.apiConfig.hasRequestBody = false;
    } else if (payload.requestBody !== undefined) {
      const hasBody = Boolean(payload.requestBody && payload.requestBody.length > 0);
      monitor.apiConfig.encryptedRequestBody = hasBody ? encryptSecret(payload.requestBody) : null;
      monitor.apiConfig.hasRequestBody = hasBody;
    }
    if (payload.contentType !== undefined) monitor.apiConfig.contentType = payload.contentType;
    if (payload.expectedContentType !== undefined) {
      monitor.apiConfig.expectedContentType = payload.expectedContentType;
    }
    if (payload.responseTimeThresholdMs !== undefined) {
      monitor.apiConfig.responseTimeThresholdMs = payload.responseTimeThresholdMs;
    }
    if (payload.assertions !== undefined) monitor.apiConfig.assertions = payload.assertions;
  }

  await monitor.save();
  return monitor.toJSON();
}

export async function deleteAdvancedMonitor(userId, monitoringType, monitorId) {
  const deleted = await AdvancedMonitor.findOneAndDelete({
    _id: monitorId,
    userId,
    monitoringType,
  });

  if (!deleted) {
    throw new AppError(`${monitoringType} monitor not found`, 404);
  }

  await AdvancedMonitoringCheck.deleteMany({ configurationId: deleted._id });
  return { deletedId: deleted._id.toString() };
}

export async function triggerManualAdvancedCheck(userId, monitoringType, monitorId, options = {}) {
  const monitor = await AdvancedMonitor.findOne({ _id: monitorId, userId, monitoringType });
  if (!monitor) {
    throw new AppError(`${monitoringType} monitor not found`, 404);
  }

  if (!monitor.isActive) {
    throw new AppError('Cannot run manual check on a paused monitor', 400);
  }

  return performAdvancedCheck(monitor, options);
}

export async function listAdvancedMonitorHistory(userId, monitoringType, monitorId, query) {
  const monitor = await AdvancedMonitor.findOne({ _id: monitorId, userId, monitoringType }).select('_id');
  if (!monitor) {
    throw new AppError(`${monitoringType} monitor not found`, 404);
  }

  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 25;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    AdvancedMonitoringCheck.find({ configurationId: monitor._id })
      .sort({ checkedAt: -1 })
      .skip(skip)
      .limit(limit),
    AdvancedMonitoringCheck.countDocuments({ configurationId: monitor._id }),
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
