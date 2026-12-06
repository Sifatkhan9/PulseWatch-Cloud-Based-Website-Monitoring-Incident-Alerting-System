import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateObjectIdParam, validateQuery } from '../../middleware/validate.js';
import {
  analyticsRangeQuerySchema,
  compareAnalyticsQuerySchema,
} from './analytics.validation.js';
import {
  compareWebsitesHandler,
  exportAnalyticsCsvHandler,
  getAdvancedAnalyticsHandler,
  getOverviewHandler,
  getWebsiteAnalyticsHandler,
  getWebsiteIncidentsHandler,
  getWebsiteResponseTimesHandler,
  getWebsiteUptimeHandler,
} from './analytics.controller.js';

const router = Router();

router.use(authenticate);

router.get('/overview', validateQuery(analyticsRangeQuerySchema), getOverviewHandler);
router.get('/advanced', validateQuery(analyticsRangeQuerySchema), getAdvancedAnalyticsHandler);
router.get('/compare', validateQuery(compareAnalyticsQuerySchema), compareWebsitesHandler);
router.get('/export', validateQuery(compareAnalyticsQuerySchema), exportAnalyticsCsvHandler);

router.get(
  '/websites/:id/uptime',
  validateObjectIdParam('id'),
  validateQuery(analyticsRangeQuerySchema),
  getWebsiteUptimeHandler
);
router.get(
  '/websites/:id/response-times',
  validateObjectIdParam('id'),
  validateQuery(analyticsRangeQuerySchema),
  getWebsiteResponseTimesHandler
);
router.get(
  '/websites/:id/incidents',
  validateObjectIdParam('id'),
  validateQuery(analyticsRangeQuerySchema),
  getWebsiteIncidentsHandler
);
router.get(
  '/websites/:id',
  validateObjectIdParam('id'),
  validateQuery(analyticsRangeQuerySchema),
  getWebsiteAnalyticsHandler
);

export default router;
