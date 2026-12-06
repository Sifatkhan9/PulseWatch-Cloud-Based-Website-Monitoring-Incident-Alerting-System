import mongoose from 'mongoose';

export const INCIDENT_STATUSES = Object.freeze({
  OPEN: 'OPEN',
  RESOLVED: 'RESOLVED',
});

export const INCIDENT_SEVERITIES = Object.freeze({
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
});

export const INCIDENT_CATEGORIES = Object.freeze({
  OUTAGE: 'OUTAGE',
  SSL_EXPIRY_WARNING: 'SSL_EXPIRY_WARNING',
  SSL_FAILURE: 'SSL_FAILURE',
  KEYWORD_FAILURE: 'KEYWORD_FAILURE',
  API_FAILURE: 'API_FAILURE',
});

const incidentSchema = new mongoose.Schema(
  {
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      default: null,
    },
    monitorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdvancedMonitor',
      default: null,
    },
    monitoringType: {
      type: String,
      enum: ['HTTP', 'SSL', 'KEYWORD', 'API'],
      default: 'HTTP',
      required: true,
    },
    incidentCategory: {
      type: String,
      enum: Object.values(INCIDENT_CATEGORIES),
      default: INCIDENT_CATEGORIES.OUTAGE,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: Object.values(INCIDENT_STATUSES),
      default: INCIDENT_STATUSES.OPEN,
      required: true,
    },
    severity: {
      type: String,
      enum: Object.values(INCIDENT_SEVERITIES),
      default: INCIDENT_SEVERITIES.MEDIUM,
      required: true,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    durationSeconds: {
      type: Number,
      default: null,
      min: 0,
    },
    failureType: {
      type: String,
      default: null,
      maxlength: 64,
    },
    failureMessage: {
      type: String,
      default: null,
      maxlength: 500,
    },
    initialStatusCode: {
      type: Number,
      default: null,
    },
    lastFailureAt: {
      type: Date,
      required: true,
    },
    recoveryStatusCode: {
      type: Number,
      default: null,
    },
    recoveryResponseTime: {
      type: Number,
      default: null,
      min: 0,
    },
    totalFailedChecks: {
      type: Number,
      default: 1,
      min: 0,
    },
    totalSuccessfulChecks: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        if (ret.websiteId && typeof ret.websiteId === 'object' && ret.websiteId._id) {
          ret.website = {
            id: ret.websiteId._id.toString(),
            name: ret.websiteId.name,
            url: ret.websiteId.url,
            currentStatus: ret.websiteId.currentStatus,
            isActive: ret.websiteId.isActive,
          };
          ret.websiteId = ret.websiteId._id.toString();
        } else if (ret.websiteId) {
          ret.websiteId = ret.websiteId.toString();
        }
        if (ret.monitorId && typeof ret.monitorId === 'object' && ret.monitorId._id) {
          ret.monitor = {
            id: ret.monitorId._id.toString(),
            name: ret.monitorId.name,
            targetUrl: ret.monitorId.targetUrl,
            monitoringType: ret.monitorId.monitoringType,
            currentStatus: ret.monitorId.currentStatus,
          };
          ret.monitorId = ret.monitorId._id.toString();
        } else if (ret.monitorId) {
          ret.monitorId = ret.monitorId.toString();
        }
        if (ret.userId) {
          ret.userId = ret.userId.toString();
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Enforces at the database level that at most one OPEN incident can exist per HTTP website
incidentSchema.index(
  { websiteId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: INCIDENT_STATUSES.OPEN,
      websiteId: { $type: 'objectId' },
      monitoringType: 'HTTP',
    },
  }
);
// Enforces at most one OPEN incident per advanced monitor & category (keeps SSL warning distinct from SSL expiry failure)
incidentSchema.index(
  { monitorId: 1, incidentCategory: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: INCIDENT_STATUSES.OPEN,
      monitorId: { $type: 'objectId' },
    },
  }
);
incidentSchema.index({ userId: 1, status: 1, startedAt: -1 });
incidentSchema.index({ userId: 1, severity: 1, startedAt: -1 });
incidentSchema.index({ websiteId: 1, startedAt: -1 });
incidentSchema.index({ monitorId: 1, startedAt: -1 });

export const Incident = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);
