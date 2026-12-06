import mongoose from 'mongoose';

export const STATUS_PAGE_THEMES = Object.freeze({
  LIGHT: 'light',
  DARK: 'dark',
  SYSTEM: 'system',
});

const statusPageServiceSchema = new mongoose.Schema(
  {
    websiteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    displayOrder: {
      type: Number,
      default: 0,
      min: 0,
    },
    isEnabled: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const statusPageSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 64,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    logoUrl: {
      type: String,
      default: null,
      trim: true,
      maxlength: 2048,
    },
    customDomain: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
      maxlength: 253,
    },
    customDomainVerified: {
      type: Boolean,
      default: false,
    },
    customDomainVerificationToken: {
      type: String,
      default: null,
      maxlength: 128,
    },
    customDomainVerifiedAt: {
      type: Date,
      default: null,
    },
    isPublished: {
      type: Boolean,
      default: false,
    },
    theme: {
      type: String,
      enum: Object.values(STATUS_PAGE_THEMES),
      default: STATUS_PAGE_THEMES.LIGHT,
    },
    accentColor: {
      type: String,
      default: '#4f46e5',
      match: /^#[0-9a-fA-F]{6}$/,
    },
    showUptime: {
      type: Boolean,
      default: true,
    },
    showIncidentHistory: {
      type: Boolean,
      default: true,
    },
    showResponseTime: {
      type: Boolean,
      default: false,
    },
    services: {
      type: [statusPageServiceSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        if (ret.userId) ret.userId = ret.userId.toString();
        if (Array.isArray(ret.services)) {
          ret.services = ret.services.map((svc) => ({
            ...svc,
            websiteId:
              svc.websiteId && typeof svc.websiteId === 'object' && svc.websiteId._id
                ? svc.websiteId._id.toString()
                : svc.websiteId?.toString(),
            ...(svc.websiteId && typeof svc.websiteId === 'object' && svc.websiteId.name
              ? {
                  websiteName: svc.websiteId.name,
                  websiteStatus: svc.websiteId.currentStatus,
                }
              : {}),
          }));
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

statusPageSchema.index({ userId: 1, createdAt: -1 });
statusPageSchema.index(
  { customDomain: 1 },
  { unique: true, partialFilterExpression: { customDomain: { $type: 'string' } } }
);
statusPageSchema.index({ 'services.websiteId': 1 });

export const StatusPage =
  mongoose.models.StatusPage || mongoose.model('StatusPage', statusPageSchema);
