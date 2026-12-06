import mongoose from 'mongoose';
import { z } from 'zod';
import { validateAndNormalizeUrl } from '../../utils/urlSafety.js';
import { STATUS_PAGE_THEMES } from './status-page.model.js';
import { MAINTENANCE_STATUSES } from './maintenance.model.js';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DOMAIN_REGEX = /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

const RESERVED_SLUGS = new Set([
  'api',
  'admin',
  'login',
  'register',
  'status',
  'health',
  'settings',
  'dashboard',
  'websites',
  'incidents',
  'analytics',
  'public',
]);

export function normalizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

const slugSchema = z
  .string()
  .trim()
  .transform(normalizeSlug)
  .refine((val) => val.length >= 3 && val.length <= 64, {
    message: 'Slug must be between 3 and 64 characters',
  })
  .refine((val) => SLUG_REGEX.test(val), {
    message: 'Slug may only contain lowercase letters, numbers, and hyphens',
  })
  .refine((val) => !RESERVED_SLUGS.has(val), {
    message: 'This slug is reserved and cannot be used',
  });

const optionalLogoUrlSchema = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((val) => (val === '' ? null : val))
  .superRefine((val, ctx) => {
    if (!val) return;
    const check = validateAndNormalizeUrl(val);
    if (!check.valid || !check.url.startsWith('https://')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Logo URL must be a valid public https:// URL',
      });
    }
  });

const optionalCustomDomainSchema = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((val) => (val ? val.toLowerCase().replace(/\.$/, '') : null))
  .refine((val) => !val || (val.length <= 253 && DOMAIN_REGEX.test(val)), {
    message: 'Custom domain must be a valid public domain name (e.g. status.example.com)',
  })
  .refine((val) => !val || (!val.endsWith('.local') && !val.endsWith('.localhost') && !val.endsWith('.internal')), {
    message: 'Local or internal domains are not allowed',
  });

export const createStatusPageSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  slug: slugSchema.optional(),
  description: z.string().trim().max(500).optional().default(''),
  logoUrl: optionalLogoUrlSchema,
  customDomain: optionalCustomDomainSchema,
  theme: z.enum(Object.values(STATUS_PAGE_THEMES)).optional().default('light'),
  accentColor: z.string().trim().regex(HEX_COLOR_REGEX, 'Accent color must be a 6-digit hex color').optional().default('#4f46e5'),
  showUptime: z.boolean().optional().default(true),
  showIncidentHistory: z.boolean().optional().default(true),
  showResponseTime: z.boolean().optional().default(false),
});

export const updateStatusPageSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    slug: slugSchema.optional(),
    description: z.string().trim().max(500).optional(),
    logoUrl: optionalLogoUrlSchema,
    customDomain: optionalCustomDomainSchema,
    theme: z.enum(Object.values(STATUS_PAGE_THEMES)).optional(),
    accentColor: z.string().trim().regex(HEX_COLOR_REGEX, 'Accent color must be a 6-digit hex color').optional(),
    showUptime: z.boolean().optional(),
    showIncidentHistory: z.boolean().optional(),
    showResponseTime: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update',
  });

export const addStatusPageWebsiteSchema = z.object({
  websiteId: z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid websiteId',
  }),
  displayName: z.string().trim().min(1).max(100).optional(),
  isEnabled: z.boolean().optional().default(true),
});

export const reorderStatusPageWebsitesSchema = z.object({
  websiteIds: z
    .array(
      z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
        message: 'Invalid websiteId in order list',
      })
    )
    .min(1, 'At least one websiteId is required'),
});

export const createMaintenanceSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160),
    description: z.string().trim().max(1000).optional().default(''),
    affectedWebsiteIds: z
      .array(
        z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
          message: 'Invalid affectedWebsiteId',
        })
      )
      .optional()
      .default([]),
    scheduledStartAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), {
      message: 'Invalid scheduledStartAt date',
    }),
    scheduledEndAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), {
      message: 'Invalid scheduledEndAt date',
    }),
    status: z.enum(Object.values(MAINTENANCE_STATUSES)).optional().default('SCHEDULED'),
  })
  .refine((d) => new Date(d.scheduledEndAt) > new Date(d.scheduledStartAt), {
    path: ['scheduledEndAt'],
    message: 'scheduledEndAt must be after scheduledStartAt',
  });

export const updateMaintenanceSchema = z
  .object({
    title: z.string().trim().min(3).max(160).optional(),
    description: z.string().trim().max(1000).optional(),
    affectedWebsiteIds: z
      .array(
        z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), {
          message: 'Invalid affectedWebsiteId',
        })
      )
      .optional(),
    scheduledStartAt: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Invalid scheduledStartAt' })
      .optional(),
    scheduledEndAt: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Invalid scheduledEndAt' })
      .optional(),
    status: z.enum(Object.values(MAINTENANCE_STATUSES)).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });
