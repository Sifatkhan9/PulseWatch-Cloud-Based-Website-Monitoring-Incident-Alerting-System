import mongoose from 'mongoose';
import { z } from 'zod';

export const ANALYTICS_RANGES = Object.freeze({
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  '90d': 90 * 24 * 60 * 60 * 1000,
});

const MAX_CUSTOM_RANGE_MS = 366 * 24 * 60 * 60 * 1000; // 1 year max bounded window

const optionalIsoDate = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
    message: 'Invalid ISO date parameter',
  });

const baseRangeFields = {
  range: z.enum(['24h', '7d', '30d', '90d', 'custom']).optional().default('24h'),
  from: optionalIsoDate,
  to: optionalIsoDate,
};

function validateAndResolveDateRange(data, ctx) {
  const now = new Date();

  if (data.range === 'custom') {
    if (!data.from || !data.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['from'],
        message: 'Both "from" and "to" ISO dates are required for custom range',
      });
      return;
    }

    const fromDate = new Date(data.from);
    const toDate = new Date(data.to);

    if (fromDate >= toDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['from'],
        message: '"from" date must be earlier than "to" date',
      });
      return;
    }

    if (toDate.getTime() - fromDate.getTime() > MAX_CUSTOM_RANGE_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'Custom date range cannot exceed 366 days',
      });
    }
  } else if (data.from && data.to) {
    const fromDate = new Date(data.from);
    const toDate = new Date(data.to);
    if (fromDate >= toDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['from'],
        message: '"from" date must be earlier than "to" date',
      });
    } else if (toDate.getTime() - fromDate.getTime() > MAX_CUSTOM_RANGE_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'Date range cannot exceed 366 days',
      });
    }
  }

  return now;
}

export function resolveDateWindow({ range = '24h', from, to }, now = new Date()) {
  let start;
  let end;

  if (range === 'custom' || (from && to)) {
    start = new Date(from);
    end = new Date(to);
  } else {
    const durationMs = ANALYTICS_RANGES[range] || ANALYTICS_RANGES['24h'];
    end = new Date(now.getTime());
    start = new Date(end.getTime() - durationMs);
  }

  const effectiveEnd = end > now ? now : end;
  const spanMs = Math.max(0, end.getTime() - start.getTime());
  const bucketUnit = spanMs <= 48 * 60 * 60 * 1000 ? 'hour' : 'day';

  return {
    range: from && to ? 'custom' : range,
    start,
    end,
    effectiveEnd,
    isIncompletePeriod: end > now,
    bucketUnit,
    timezone: 'UTC',
  };
}

export const analyticsRangeQuerySchema = z
  .object(baseRangeFields)
  .superRefine(validateAndResolveDateRange);

export const compareAnalyticsQuerySchema = z
  .object({
    ...baseRangeFields,
    websiteIds: z
      .string()
      .trim()
      .optional()
      .transform((val) =>
        val
          ? val
              .split(',')
              .map((id) => id.trim())
              .filter(Boolean)
          : []
      )
      .refine((ids) => ids.length <= 20, {
        message: 'You can compare at most 20 websites at once',
      })
      .refine((ids) => ids.every((id) => mongoose.Types.ObjectId.isValid(id)), {
        message: 'All websiteIds must be valid MongoDB ObjectIds',
      }),
  })
  .superRefine(validateAndResolveDateRange);
