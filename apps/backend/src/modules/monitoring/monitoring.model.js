import mongoose from 'mongoose';
import { WEBSITE_STATUSES } from '../websites/website.model.js';

export const MONITORING_ERROR_TYPES = Object.freeze({
  TIMEOUT: 'TIMEOUT',
  DNS_ERROR: 'DNS_ERROR',
  CONNECTION_ERROR: 'CONNECTION_ERROR',
  TLS_ERROR: 'TLS_ERROR',
  INVALID_URL: 'INVALID_URL',
  UNSAFE_DESTINATION: 'UNSAFE_DESTINATION',
  HTTP_ERROR: 'HTTP_ERROR',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
});

const monitoringCheckSchema = new mongoose.Schema(
  {
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(WEBSITE_STATUSES),
      required: true,
    },
    statusCode: {
      type: Number,
      default: null,
    },
    responseTime: {
      type: Number,
      required: true,
      min: 0,
    },
    errorType: {
      type: String,
      enum: [...Object.values(MONITORING_ERROR_TYPES), null],
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
      maxlength: 500,
    },
    checkedAt: {
      type: Date,
      required: true,
      default: Date.now,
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
        ret.websiteId = ret.websiteId.toString();
        ret.userId = ret.userId.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.websiteId = ret.websiteId.toString();
        ret.userId = ret.userId.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

monitoringCheckSchema.index({ websiteId: 1, checkedAt: -1 });
monitoringCheckSchema.index({ userId: 1, checkedAt: -1 });
monitoringCheckSchema.index({ websiteId: 1, status: 1, checkedAt: -1 });
monitoringCheckSchema.index(
  { jobId: 1 },
  { unique: true, partialFilterExpression: { jobId: { $type: 'string' } } }
);

export const MonitoringCheck =
  mongoose.models.MonitoringCheck || mongoose.model('MonitoringCheck', monitoringCheckSchema);
