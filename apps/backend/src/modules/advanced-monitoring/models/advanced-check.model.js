import mongoose from 'mongoose';
import {
  ADVANCED_MONITOR_STATUSES,
  ADVANCED_MONITOR_TYPES,
} from './advanced-monitor.model.js';

export const ADVANCED_ERROR_TYPES = Object.freeze({
  TIMEOUT: 'TIMEOUT',
  DNS_ERROR: 'DNS_ERROR',
  CONNECTION_ERROR: 'CONNECTION_ERROR',
  TLS_ERROR: 'TLS_ERROR',
  CERT_EXPIRED: 'CERT_EXPIRED',
  CERT_NOT_YET_VALID: 'CERT_NOT_YET_VALID',
  CERT_EXPIRING_SOON: 'CERT_EXPIRING_SOON',
  HOSTNAME_MISMATCH: 'HOSTNAME_MISMATCH',
  INVALID_URL: 'INVALID_URL',
  UNSAFE_DESTINATION: 'UNSAFE_DESTINATION',
  HTTP_ERROR: 'HTTP_ERROR',
  KEYWORD_NOT_FOUND: 'KEYWORD_NOT_FOUND',
  FORBIDDEN_KEYWORD_FOUND: 'FORBIDDEN_KEYWORD_FOUND',
  RESPONSE_TOO_LARGE: 'RESPONSE_TOO_LARGE',
  INVALID_JSON: 'INVALID_JSON',
  CONTENT_TYPE_MISMATCH: 'CONTENT_TYPE_MISMATCH',
  ASSERTION_FAILED: 'ASSERTION_FAILED',
  RESPONSE_TIME_EXCEEDED: 'RESPONSE_TIME_EXCEEDED',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
});

const advancedMonitoringCheckSchema = new mongoose.Schema(
  {
    configurationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdvancedMonitor',
      required: true,
    },
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    monitoringType: {
      type: String,
      enum: Object.values(ADVANCED_MONITOR_TYPES),
      required: true,
    },
    status: {
      type: String,
      enum: [
        ADVANCED_MONITOR_STATUSES.HEALTHY,
        ADVANCED_MONITOR_STATUSES.WARNING,
        ADVANCED_MONITOR_STATUSES.FAILED,
      ],
      required: true,
    },
    checkedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    responseTime: {
      type: Number,
      default: 0,
      min: 0,
    },
    resultData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    errorType: {
      type: String,
      enum: [...Object.values(ADVANCED_ERROR_TYPES), null],
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
      maxlength: 500,
    },
    jobId: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.configurationId = ret.configurationId.toString();
        if (ret.websiteId) ret.websiteId = ret.websiteId.toString();
        ret.userId = ret.userId.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

advancedMonitoringCheckSchema.index({ configurationId: 1, checkedAt: -1 });
advancedMonitoringCheckSchema.index({ userId: 1, monitoringType: 1, checkedAt: -1 });
advancedMonitoringCheckSchema.index({ configurationId: 1, status: 1, checkedAt: -1 });
advancedMonitoringCheckSchema.index(
  { jobId: 1 },
  { unique: true, partialFilterExpression: { jobId: { $type: 'string' } } }
);

export const AdvancedMonitoringCheck =
  mongoose.models.AdvancedMonitoringCheck ||
  mongoose.model('AdvancedMonitoringCheck', advancedMonitoringCheckSchema);
