import { Router } from 'express';
import { validateObjectIdParam, validateQuery } from '../../middleware/validate.js';
import { manualCheckRateLimiter } from '../../middleware/rateLimiter.js';
import { listChecksQuerySchema } from './monitoring.validation.js';
import {
  getLatestCheckHandler,
  listChecksHandler,
  runManualCheckHandler,
} from './monitoring.controller.js';

const router = Router();

router.post(
  '/:id/check',
  validateObjectIdParam('id'),
  manualCheckRateLimiter,
  runManualCheckHandler
);

router.get(
  '/:id/checks/latest',
  validateObjectIdParam('id'),
  getLatestCheckHandler
);

router.get(
  '/:id/checks',
  validateObjectIdParam('id'),
  validateQuery(listChecksQuerySchema),
  listChecksHandler
);

export default router;
