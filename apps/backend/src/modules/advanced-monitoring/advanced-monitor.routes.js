import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { manualCheckRateLimiter } from '../../middleware/rateLimiter.js';
import { validateBody, validateObjectIdParam, validateQuery } from '../../middleware/validate.js';
import { ADVANCED_MONITOR_TYPES } from './models/advanced-monitor.model.js';
import {
  createApiMonitorSchema,
  createKeywordMonitorSchema,
  createSslMonitorSchema,
  historyQuerySchema,
  updateApiMonitorSchema,
  updateKeywordMonitorSchema,
  updateSslMonitorSchema,
} from './advanced-monitor.validation.js';
import { createAdvancedMonitorHandlers } from './advanced-monitor.controller.js';

function buildMonitorRouter(monitoringType, createSchema, updateSchema) {
  const router = Router();
  const handlers = createAdvancedMonitorHandlers(monitoringType);

  router.use(authenticate);

  router.post('/', validateBody(createSchema), handlers.createHandler);
  router.get('/', handlers.listHandler);
  router.get('/:id', validateObjectIdParam('id'), handlers.getHandler);
  router.patch('/:id', validateObjectIdParam('id'), validateBody(updateSchema), handlers.updateHandler);
  router.delete('/:id', validateObjectIdParam('id'), handlers.deleteHandler);
  router.post('/:id/check', validateObjectIdParam('id'), manualCheckRateLimiter, handlers.checkNowHandler);
  router.get(
    '/:id/checks',
    validateObjectIdParam('id'),
    validateQuery(historyQuerySchema),
    handlers.historyHandler
  );

  return router;
}

export const sslMonitorRoutes = buildMonitorRouter(
  ADVANCED_MONITOR_TYPES.SSL,
  createSslMonitorSchema,
  updateSslMonitorSchema
);

export const keywordMonitorRoutes = buildMonitorRouter(
  ADVANCED_MONITOR_TYPES.KEYWORD,
  createKeywordMonitorSchema,
  updateKeywordMonitorSchema
);

export const apiMonitorRoutes = buildMonitorRouter(
  ADVANCED_MONITOR_TYPES.API,
  createApiMonitorSchema,
  updateApiMonitorSchema
);
