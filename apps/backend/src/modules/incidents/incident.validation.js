import mongoose from 'mongoose';
import { z } from 'zod';
import { INCIDENT_SEVERITIES, INCIDENT_STATUSES } from './incident.model.js';

const optionalIsoDate = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
    message: 'Invalid ISO date parameter',
  });

const optionalObjectId = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid websiteId parameter',
  });

export const listIncidentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z
    .enum(['all', ...Object.values(INCIDENT_STATUSES)])
    .optional()
    .default('all'),
  severity: z
    .enum(['all', ...Object.values(INCIDENT_SEVERITIES)])
    .optional()
    .default('all'),
  websiteId: optionalObjectId,
  from: optionalIsoDate,
  to: optionalIsoDate,
  sort: z.enum(['newest', 'oldest']).optional().default('newest'),
});
