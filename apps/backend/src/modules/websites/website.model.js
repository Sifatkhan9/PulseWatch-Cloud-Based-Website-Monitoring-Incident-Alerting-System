import mongoose from 'mongoose';

export const WEBSITE_STATUSES = Object.freeze({
  UP: 'UP',
  DOWN: 'DOWN',
  UNKNOWN: 'UNKNOWN',
});

export const WEBSITE_CHECK_TYPES = Object.freeze({
  HTTP: 'HTTP',
  API: 'API',
  SSL: 'SSL',
  KEYWORD: 'KEYWORD',
});

export const ALLOWED_MONITORING_INTERVALS = Object.freeze([30, 60, 120, 300, 600]);

const websiteSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    normalizedUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    monitoringInterval: {
      type: Number,
      enum: ALLOWED_MONITORING_INTERVALS,
      default: 60,
      required: true,
    },
    timeout: {
      type: Number,
      min: 1000,
      max: 30000,
      default: 10000,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    currentStatus: {
      type: String,
      enum: Object.values(WEBSITE_STATUSES),
      default: WEBSITE_STATUSES.UNKNOWN,
      required: true,
    },
    checkType: {
      type: String,
      enum: Object.values(WEBSITE_CHECK_TYPES),
      default: WEBSITE_CHECK_TYPES.HTTP,
      required: true,
    },
    expectedStatusCodes: {
      type: [Number],
      default: [200],
      validate: {
        validator(codes) {
          return (
            Array.isArray(codes) &&
            codes.length >= 1 &&
            codes.length <= 20 &&
            codes.every((code) => Number.isInteger(code) && code >= 100 && code <= 599)
          );
        },
        message: 'expectedStatusCodes must contain between 1 and 20 valid HTTP status codes (100-599)',
      },
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    lastResponseTime: {
      type: Number,
      default: null,
      min: 0,
    },
    lastStatusCode: {
      type: Number,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 500,
    },
    monitoringEnabled: {
      type: Boolean,
      default: true,
      required: true,
    },
    nextCheckAt: {
      type: Date,
      default: Date.now,
    },
    lastScheduledAt: {
      type: Date,
      default: null,
    },
    monitoringLeaseUntil: {
      type: Date,
      default: null,
    },
    monitoringLeaseId: {
      type: String,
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
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.normalizedUrl;
        delete ret.monitoringLeaseId;
        delete ret.monitoringLeaseUntil;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.normalizedUrl;
        delete ret.monitoringLeaseId;
        delete ret.monitoringLeaseUntil;
        return ret;
      },
    },
  }
);

// Prevent duplicate URLs per user while allowing different users to monitor the same URL
websiteSchema.index({ userId: 1, normalizedUrl: 1 }, { unique: true });
websiteSchema.index({ userId: 1, createdAt: -1 });
websiteSchema.index({ userId: 1, isActive: 1, currentStatus: 1 });
websiteSchema.index({ isActive: 1, monitoringEnabled: 1, nextCheckAt: 1, monitoringLeaseUntil: 1 });

export const Website = mongoose.models.Website || mongoose.model('Website', websiteSchema);
