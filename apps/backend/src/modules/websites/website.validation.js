import { z } from 'zod';
import { validateAndNormalizeUrl } from '../../utils/urlSafety.js';
import {
  ALLOWED_MONITORING_INTERVALS,
  WEBSITE_CHECK_TYPES,
  WEBSITE_STATUSES,
} from './website.model.js';

const safeUrlSchema = z
  .string()
  .trim()
  .min(1, 'Website URL is required')
  .max(2048, 'Website URL must be at most 2048 characters')
  .superRefine((raw, ctx) => {
    const result = validateAndNormalizeUrl(raw);
    if (!result.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: result.reason,
      });
    }
  })
  .transform((raw) => validateAndNormalizeUrl(raw));

const monitoringIntervalSchema = z.coerce
  .number()
  .int('Monitoring interval must be an integer')
  .refine((val) => ALLOWED_MONITORING_INTERVALS.includes(val), {
    message: `Monitoring interval must be one of: ${ALLOWED_MONITORING_INTERVALS.join(', ')} seconds`,
  });

const timeoutSchema = z.coerce
  .number()
  .int('Timeout must be an integer')
  .min(1000, 'Timeout must be at least 1000ms (1 second)')
  .max(30000, 'Timeout must be at most 30000ms (30 seconds)');

const expectedStatusCodesSchema = z
  .array(z.coerce.number().int().min(100).max(599))
  .min(1, 'At least one expected HTTP status code is required')
  .max(20, 'At most 20 expected HTTP status codes are allowed')
  .transform((codes) => [...new Set(codes)].sort((a, b) => a - b));

const checkTypeSchema = z.enum(Object.values(WEBSITE_CHECK_TYPES));

export const createWebsiteSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Website name must be at least 2 characters')
    .max(100, 'Website name must be at most 100 characters'),
  url: safeUrlSchema,
  monitoringInterval: monitoringIntervalSchema.default(60),
  timeout: timeoutSchema.default(10000),
  checkType: checkTypeSchema.default(WEBSITE_CHECK_TYPES.HTTP),
  expectedStatusCodes: expectedStatusCodesSchema.default([200]),
});

export const updateWebsiteSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Website name must be at least 2 characters')
      .max(100, 'Website name must be at most 100 characters')
      .optional(),
    url: safeUrlSchema.optional(),
    monitoringInterval: monitoringIntervalSchema.optional(),
    timeout: timeoutSchema.optional(),
    checkType: checkTypeSchema.optional(),
    expectedStatusCodes: expectedStatusCodesSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update',
  });

export const listWebsitesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().max(200).optional().default(''),
  active: z.enum(['all', 'active', 'paused']).optional().default('all'),
  status: z
    .enum(['all', ...Object.values(WEBSITE_STATUSES)])
    .optional()
    .default('all'),
  sort: z.enum(['newest', 'oldest']).optional().default('newest'),
});
