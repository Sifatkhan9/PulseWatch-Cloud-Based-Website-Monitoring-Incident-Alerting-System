import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import {
  validateBody,
  validateObjectIdParam,
  validateQuery,
} from '../../middleware/validate.js';
import { testEmailRateLimiter } from '../../middleware/rateLimiter.js';
import {
  listNotificationsQuerySchema,
  updateNotificationPreferencesSchema,
} from './notification.validation.js';
import {
  getNotificationByIdHandler,
  getPreferencesHandler,
  listNotificationsHandler,
  sendTestEmailHandler,
  updatePreferencesHandler,
} from './notification.controller.js';

const router = Router();

router.use(authenticate);

router.get('/preferences', getPreferencesHandler);
router.patch(
  '/preferences',
  validateBody(updateNotificationPreferencesSchema),
  updatePreferencesHandler
);
router.post('/test-email', testEmailRateLimiter, sendTestEmailHandler);
router.get('/', validateQuery(listNotificationsQuerySchema), listNotificationsHandler);
router.get('/:id', validateObjectIdParam('id'), getNotificationByIdHandler);

export default router;
