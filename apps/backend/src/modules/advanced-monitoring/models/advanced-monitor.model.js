import mongoose from 'mongoose';

export const ADVANCED_MONITOR_TYPES = Object.freeze({
  SSL: 'SSL',
  KEYWORD: 'KEYWORD',
  API: 'API',
});

export const ADVANCED_MONITOR_STATUSES = Object.freeze({
  HEALTHY: 'HEALTHY',
  WARNING: 'WARNING',
  FAILED: 'FAILED',
  UNKNOWN: 'UNKNOWN',
});

export const KEYWORD_CONDITIONS = Object.freeze({
  KEYWORD_EXISTS: 'KEYWORD_EXISTS',
  KEYWORD_MISSING: 'KEYWORD_MISSING',
});

export const KEYWORD_MATCH_MODES = Object.freeze({
  TEXT: 'TEXT',
  RAW: 'RAW',
});

export const API_HTTP_METHODS = Object.freeze(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

export const JSON_ASSERTION_OPERATORS = Object.freeze([
  'equals',
  'notEquals',
  'exists',
  'notExists',
  'contains',
  'greaterThan',
  'lessThan',
]);

export const ADVANCED_INTERVALS = Object.freeze([60, 120, 300, 600, 1800, 3600, 86400]);

const apiHeaderSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    value: {
      type: String,
      default: null,
      maxlength: 2000,
    },
    encryptedValue: {
      type: String,
      default: null,
    },
    isSecret: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const jsonAssertionSchema = new mongoose.Schema(
  {
    path: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    operator: {
      type: String,
      enum: JSON_ASSERTION_OPERATORS,
      required: true,
    },
    expectedValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false }
);

const sslConfigSchema = new mongoose.Schema(
  {
    warningThresholdsDays: {
      type: [Number],
      default: () => [30, 14, 7],
    },
    alertOnWarning: {
      type: Boolean,
      default: true,
    },
    checkHostname: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const keywordConfigSchema = new mongoose.Schema(
  {
    keyword: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    condition: {
      type: String,
      enum: Object.values(KEYWORD_CONDITIONS),
      default: KEYWORD_CONDITIONS.KEYWORD_EXISTS,
    },
    matchMode: {
      type: String,
      enum: Object.values(KEYWORD_MATCH_MODES),
      default: KEYWORD_MATCH_MODES.TEXT,
    },
    caseSensitive: {
      type: Boolean,
      default: false,
    },
    maxResponseSizeBytes: {
      type: Number,
      default: 512 * 1024,
      min: 1024,
      max: 2 * 1024 * 1024,
    },
  },
  { _id: false }
);

const apiConfigSchema = new mongoose.Schema(
  {
    method: {
      type: String,
      enum: API_HTTP_METHODS,
      default: 'GET',
    },
    expectedStatusCodes: {
      type: [Number],
      default: () => [200],
    },
    headers: {
      type: [apiHeaderSchema],
      default: () => [],
    },
    encryptedRequestBody: {
      type: String,
      default: null,
    },
    hasRequestBody: {
      type: Boolean,
      default: false,
    },
    contentType: {
      type: String,
      default: 'application/json',
      maxlength: 120,
    },
    expectedContentType: {
      type: String,
      default: null,
      maxlength: 120,
    },
    responseTimeThresholdMs: {
      type: Number,
      default: null,
      min: 50,
      max: 60000,
    },
    assertions: {
      type: [jsonAssertionSchema],
      default: () => [],
    },
  },
  { _id: false }
);

function sanitizeApiConfigForResponse(apiConfig) {
  if (!apiConfig) return null;
  const safeHeaders = Array.isArray(apiConfig.headers)
    ? apiConfig.headers.map((h) => ({
        name: h.name,
        isSecret: Boolean(h.isSecret || h.encryptedValue),
        hasValue: Boolean(h.encryptedValue || (h.value !== null && h.value !== undefined && h.value !== '')),
        value: h.isSecret || h.encryptedValue ? null : h.value,
        maskedValue: h.isSecret || h.encryptedValue ? '••••••••' : null,
      }))
    : [];

  return {
    method: apiConfig.method || 'GET',
    expectedStatusCodes: apiConfig.expectedStatusCodes || [200],
    headers: safeHeaders,
    hasRequestBody: Boolean(apiConfig.hasRequestBody || apiConfig.encryptedRequestBody),
    contentType: apiConfig.contentType || 'application/json',
    expectedContentType: apiConfig.expectedContentType || null,
    responseTimeThresholdMs: apiConfig.responseTimeThresholdMs ?? null,
    assertions: Array.isArray(apiConfig.assertions) ? apiConfig.assertions : [],
  };
}

const advancedMonitorSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      default: null,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    monitoringType: {
      type: String,
      enum: Object.values(ADVANCED_MONITOR_TYPES),
      required: true,
    },
    targetUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    monitoringInterval: {
      type: Number,
      default: 300,
      min: 30,
      max: 86400,
    },
    timeout: {
      type: Number,
      default: 10000,
      min: 1000,
      max: 30000,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    monitoringEnabled: {
      type: Boolean,
      default: true,
    },
    currentStatus: {
      type: String,
      enum: Object.values(ADVANCED_MONITOR_STATUSES),
      default: ADVANCED_MONITOR_STATUSES.UNKNOWN,
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    nextCheckAt: {
      type: Date,
      default: () => new Date(),
    },
    lastResponseTime: {
      type: Number,
      default: null,
      min: 0,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 500,
    },
    lastResultSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    consecutiveFailures: {
      type: Number,
      default: 0,
      min: 0,
    },
    consecutiveSuccesses: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastIncidentProcessedAt: {
      type: Date,
      default: null,
    },
    monitoringLeaseId: {
      type: String,
      default: null,
    },
    monitoringLeaseUntil: {
      type: Date,
      default: null,
    },
    sslConfig: {
      type: sslConfigSchema,
      default: null,
    },
    keywordConfig: {
      type: keywordConfigSchema,
      default: null,
    },
    apiConfig: {
      type: apiConfigSchema,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.userId = ret.userId.toString();
        if (ret.websiteId) ret.websiteId = ret.websiteId.toString();
        if (ret.apiConfig) {
          ret.apiConfig = sanitizeApiConfigForResponse(ret.apiConfig);
        }
        delete ret._id;
        delete ret.__v;
        delete ret.monitoringLeaseId;
        delete ret.monitoringLeaseUntil;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        if (ret.apiConfig) {
          ret.apiConfig = sanitizeApiConfigForResponse(ret.apiConfig);
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

advancedMonitorSchema.index({ userId: 1, monitoringType: 1, createdAt: -1 });
advancedMonitorSchema.index({ isActive: 1, monitoringEnabled: 1, nextCheckAt: 1 });
advancedMonitorSchema.index({ monitoringLeaseUntil: 1 });
advancedMonitorSchema.index({ websiteId: 1, monitoringType: 1 });

export const AdvancedMonitor =
  mongoose.models.AdvancedMonitor || mongoose.model('AdvancedMonitor', advancedMonitorSchema);
