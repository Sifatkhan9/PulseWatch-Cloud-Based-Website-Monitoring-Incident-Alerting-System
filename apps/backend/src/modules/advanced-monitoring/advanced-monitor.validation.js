import { z } from 'zod';
import { validateAndNormalizeUrl } from '../../utils/urlSafety.js';
import {
  API_HTTP_METHODS,
  JSON_ASSERTION_OPERATORS,
  KEYWORD_CONDITIONS,
  KEYWORD_MATCH_MODES,
} from './models/advanced-monitor.model.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const safeUrlSchema = z
  .string()
  .trim()
  .min(8, 'Target URL is required')
  .max(2048, 'Target URL is too long')
  .superRefine((val, ctx) => {
    const check = validateAndNormalizeUrl(val);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.reason || 'Unsafe or invalid URL',
      });
    }
  });

const safeHttpsUrlSchema = z
  .string()
  .trim()
  .min(8, 'Target HTTPS URL is required')
  .max(2048, 'Target URL is too long')
  .transform((val) => {
    if (!/^https?:\/\//i.test(val)) {
      return `https://${val}`;
    }
    return val;
  })
  .superRefine((val, ctx) => {
    let parsed;
    try {
      parsed = new URL(val);
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid HTTPS URL' });
      return;
    }
    if (parsed.protocol !== 'https:') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'SSL monitoring requires an HTTPS target URL',
      });
      return;
    }
    const check = validateAndNormalizeUrl(val);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.reason || 'Unsafe or invalid HTTPS target',
      });
    }
  });

const baseFields = {
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  websiteId: z.string().regex(objectIdRegex, 'Invalid websiteId').nullable().optional(),
  monitoringInterval: z.coerce.number().int().min(30).max(86400).default(300),
  timeout: z.coerce.number().int().min(1000).max(30000).default(10000),
  isActive: z.boolean().optional().default(true),
};

export const createSslMonitorSchema = z.object({
  ...baseFields,
  targetUrl: safeHttpsUrlSchema,
  warningThresholdsDays: z
    .array(z.coerce.number().int().min(1).max(365))
    .min(1)
    .max(5)
    .default([30, 14, 7])
    .transform((arr) => [...new Set(arr)].sort((a, b) => b - a)),
  alertOnWarning: z.boolean().default(true),
});

export const updateSslMonitorSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    websiteId: z.string().regex(objectIdRegex).nullable().optional(),
    targetUrl: safeHttpsUrlSchema.optional(),
    monitoringInterval: z.coerce.number().int().min(30).max(86400).optional(),
    timeout: z.coerce.number().int().min(1000).max(30000).optional(),
    isActive: z.boolean().optional(),
    warningThresholdsDays: z
      .array(z.coerce.number().int().min(1).max(365))
      .min(1)
      .max(5)
      .transform((arr) => [...new Set(arr)].sort((a, b) => b - a))
      .optional(),
    alertOnWarning: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'At least one field is required' });

export const createKeywordMonitorSchema = z.object({
  ...baseFields,
  targetUrl: safeUrlSchema,
  keyword: z.string().trim().min(1, 'Keyword is required').max(500),
  condition: z.enum(Object.values(KEYWORD_CONDITIONS)).default(KEYWORD_CONDITIONS.KEYWORD_EXISTS),
  matchMode: z.enum(Object.values(KEYWORD_MATCH_MODES)).default(KEYWORD_MATCH_MODES.TEXT),
  caseSensitive: z.boolean().default(false),
  maxResponseSizeBytes: z.coerce
    .number()
    .int()
    .min(1024)
    .max(2 * 1024 * 1024)
    .default(512 * 1024),
});

export const updateKeywordMonitorSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    websiteId: z.string().regex(objectIdRegex).nullable().optional(),
    targetUrl: safeUrlSchema.optional(),
    monitoringInterval: z.coerce.number().int().min(30).max(86400).optional(),
    timeout: z.coerce.number().int().min(1000).max(30000).optional(),
    isActive: z.boolean().optional(),
    keyword: z.string().trim().min(1).max(500).optional(),
    condition: z.enum(Object.values(KEYWORD_CONDITIONS)).optional(),
    matchMode: z.enum(Object.values(KEYWORD_MATCH_MODES)).optional(),
    caseSensitive: z.boolean().optional(),
    maxResponseSizeBytes: z.coerce
      .number()
      .int()
      .min(1024)
      .max(2 * 1024 * 1024)
      .optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'At least one field is required' });

const apiHeaderInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Header name is required')
    .max(100)
    .regex(/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/, 'Invalid HTTP header name'),
  value: z.string().max(2000).optional().nullable(),
  isSecret: z.boolean().optional().default(false),
  keepExisting: z.boolean().optional().default(false),
});

const jsonAssertionInputSchema = z.object({
  path: z
    .string()
    .trim()
    .min(1, 'JSON path is required')
    .max(200)
    .regex(/^[A-Za-z0-9_.\-[\]]+$/, 'JSON path may only contain letters, numbers, dots, underscores, hyphens, and brackets'),
  operator: z.enum(JSON_ASSERTION_OPERATORS),
  expectedValue: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
});

export const createApiMonitorSchema = z.object({
  ...baseFields,
  targetUrl: safeUrlSchema,
  method: z.enum(API_HTTP_METHODS).default('GET'),
  expectedStatusCodes: z
    .array(z.coerce.number().int().min(100).max(599))
    .min(1)
    .max(20)
    .default([200]),
  headers: z.array(apiHeaderInputSchema).max(25).default([]),
  requestBody: z.string().max(64 * 1024).nullable().optional(),
  contentType: z.string().trim().max(120).default('application/json'),
  expectedContentType: z.string().trim().max(120).nullable().optional(),
  responseTimeThresholdMs: z.coerce.number().int().min(50).max(60000).nullable().optional(),
  assertions: z.array(jsonAssertionInputSchema).max(25).default([]),
});

export const updateApiMonitorSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    websiteId: z.string().regex(objectIdRegex).nullable().optional(),
    targetUrl: safeUrlSchema.optional(),
    monitoringInterval: z.coerce.number().int().min(30).max(86400).optional(),
    timeout: z.coerce.number().int().min(1000).max(30000).optional(),
    isActive: z.boolean().optional(),
    method: z.enum(API_HTTP_METHODS).optional(),
    expectedStatusCodes: z.array(z.coerce.number().int().min(100).max(599)).min(1).max(20).optional(),
    headers: z.array(apiHeaderInputSchema).max(25).optional(),
    requestBody: z.string().max(64 * 1024).nullable().optional(),
    clearRequestBody: z.boolean().optional(),
    contentType: z.string().trim().max(120).optional(),
    expectedContentType: z.string().trim().max(120).nullable().optional(),
    responseTimeThresholdMs: z.coerce.number().int().min(50).max(60000).nullable().optional(),
    assertions: z.array(jsonAssertionInputSchema).max(25).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'At least one field is required' });

export const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
