import mongoose from 'mongoose';

export const MAINTENANCE_STATUSES = Object.freeze({
  SCHEDULED: 'SCHEDULED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
});

const maintenanceSchema = new mongoose.Schema(
  {
    statusPageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StatusPage',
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
      minlength: 3,
      maxlength: 160,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
    affectedWebsiteIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'Website',
      default: [],
    },
    scheduledStartAt: {
      type: Date,
      required: true,
    },
    scheduledEndAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(MAINTENANCE_STATUSES),
      default: MAINTENANCE_STATUSES.SCHEDULED,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        ret.statusPageId = ret.statusPageId.toString();
        ret.userId = ret.userId.toString();
        ret.affectedWebsiteIds = (ret.affectedWebsiteIds || []).map((id) => id.toString());
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

maintenanceSchema.index({ statusPageId: 1, scheduledStartAt: -1 });
maintenanceSchema.index({ userId: 1, statusPageId: 1 });

export const Maintenance =
  mongoose.models.Maintenance || mongoose.model('Maintenance', maintenanceSchema);
