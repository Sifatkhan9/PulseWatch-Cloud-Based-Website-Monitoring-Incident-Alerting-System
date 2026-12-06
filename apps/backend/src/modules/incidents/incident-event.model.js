import mongoose from 'mongoose';

export const INCIDENT_EVENT_TYPES = Object.freeze({
  INCIDENT_OPENED: 'INCIDENT_OPENED',
  FAILURE_DETECTED: 'FAILURE_DETECTED',
  FAILURE_CONTINUED: 'FAILURE_CONTINUED',
  RECOVERY_DETECTED: 'RECOVERY_DETECTED',
  INCIDENT_RESOLVED: 'INCIDENT_RESOLVED',
});

const incidentEventSchema = new mongoose.Schema(
  {
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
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
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    checkId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MonitoringCheck',
      default: null,
    },
    eventType: {
      type: String,
      enum: Object.values(INCIDENT_EVENT_TYPES),
      required: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.incidentId = ret.incidentId.toString();
        if (ret.websiteId) ret.websiteId = ret.websiteId.toString();
        if (ret.monitorId) ret.monitorId = ret.monitorId.toString();
        ret.userId = ret.userId.toString();
        if (ret.checkId) ret.checkId = ret.checkId.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

incidentEventSchema.index({ incidentId: 1, createdAt: 1 });
// Prevents duplicate timeline events if the same check is somehow re-evaluated
incidentEventSchema.index(
  { incidentId: 1, checkId: 1, eventType: 1 },
  { unique: true, partialFilterExpression: { checkId: { $type: 'objectId' } } }
);

export const IncidentEvent =
  mongoose.models.IncidentEvent || mongoose.model('IncidentEvent', incidentEventSchema);
