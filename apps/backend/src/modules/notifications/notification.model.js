import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze({
  INCIDENT_OPENED: 'INCIDENT_OPENED',
  INCIDENT_RESOLVED: 'INCIDENT_RESOLVED',
  SSL_EXPIRY_WARNING: 'SSL_EXPIRY_WARNING',
  SSL_EXPIRED: 'SSL_EXPIRED',
  KEYWORD_FAILURE: 'KEYWORD_FAILURE',
  API_FAILURE: 'API_FAILURE',
  MONITOR_RECOVERY: 'MONITOR_RECOVERY',
  TEST_EMAIL: 'TEST_EMAIL',
});

export const NOTIFICATION_CHANNELS = Object.freeze({
  EMAIL: 'EMAIL',
});

export const NOTIFICATION_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  QUEUED: 'QUEUED',
  SENT: 'SENT',
  FAILED: 'FAILED',
});

const notificationSchema = new mongoose.Schema(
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
    monitorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdvancedMonitor',
      default: null,
    },
    dedupeKey: {
      type: String,
      default: null,
      maxlength: 160,
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null,
    },
    incidentEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IncidentEvent',
      default: null,
    },
    type: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPES),
      required: true,
    },
    channel: {
      type: String,
      enum: Object.values(NOTIFICATION_CHANNELS),
      default: NOTIFICATION_CHANNELS.EMAIL,
      required: true,
    },
    recipient: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    status: {
      type: String,
      enum: Object.values(NOTIFICATION_STATUSES),
      default: NOTIFICATION_STATUSES.PENDING,
      required: true,
    },
    provider: {
      type: String,
      default: null,
      maxlength: 64,
    },
    providerMessageId: {
      type: String,
      default: null,
      maxlength: 200,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 500,
    },
    queuedAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    failedAt: {
      type: Date,
      default: null,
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
          };
          ret.websiteId = ret.websiteId._id.toString();
        } else if (ret.websiteId) {
          ret.websiteId = ret.websiteId.toString();
        }
        if (ret.incidentId) ret.incidentId = ret.incidentId.toString();
        if (ret.monitorId) ret.monitorId = ret.monitorId.toString();
        if (ret.incidentEventId) ret.incidentEventId = ret.incidentEventId.toString();
        if (ret.userId) ret.userId = ret.userId.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.payload;
        return ret;
      },
    },
  }
);

// Guarantees duplicate incident events can never create duplicate email notifications
notificationSchema.index(
  { incidentEventId: 1, channel: 1 },
  { unique: true, partialFilterExpression: { incidentEventId: { $type: 'objectId' } } }
);
notificationSchema.index({ status: 1, createdAt: 1 });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, status: 1, type: 1, createdAt: -1 });

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
