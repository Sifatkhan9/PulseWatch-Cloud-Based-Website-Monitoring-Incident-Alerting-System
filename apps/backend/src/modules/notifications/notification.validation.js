import { z } from 'zod';
import { NOTIFICATION_STATUSES, NOTIFICATION_TYPES } from './notification.model.js';

export const updateNotificationPreferencesSchema = z
  .object({
    emailEnabled: z.boolean().optional(),
    incidentOpenedEmail: z.boolean().optional(),
    incidentResolvedEmail: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one notification preference must be provided',
  });

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  type: z
    .enum(['all', ...Object.values(NOTIFICATION_TYPES)])
    .optional()
    .default('all'),
  status: z
    .enum(['all', ...Object.values(NOTIFICATION_STATUSES)])
    .optional()
    .default('all'),
});
