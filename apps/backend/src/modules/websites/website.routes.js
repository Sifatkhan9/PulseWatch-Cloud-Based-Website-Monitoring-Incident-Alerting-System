import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import {
  validateBody,
  validateObjectIdParam,
  validateQuery,
} from '../../middleware/validate.js';
import { websiteCreateRateLimiter } from '../../middleware/rateLimiter.js';
import {
  createWebsiteSchema,
  listWebsitesQuerySchema,
  updateWebsiteSchema,
} from './website.validation.js';
import {
  createWebsiteHandler,
  deleteWebsiteHandler,
  getWebsiteByIdHandler,
  getWebsiteStatsHandler,
  listWebsitesHandler,
  pauseWebsiteHandler,
  resumeWebsiteHandler,
  updateWebsiteHandler,
} from './website.controller.js';
import monitoringRoutes from '../monitoring/monitoring.routes.js';
import { listIncidentsQuerySchema } from '../incidents/incident.validation.js';
import { listWebsiteIncidentsHandler } from '../incidents/incident.controller.js';

const router = Router();

router.use(authenticate);

router.get('/stats', getWebsiteStatsHandler);
router.post('/', websiteCreateRateLimiter, validateBody(createWebsiteSchema), createWebsiteHandler);
router.get('/', validateQuery(listWebsitesQuerySchema), listWebsitesHandler);
router.use('/', monitoringRoutes);
router.get(
  '/:id/incidents',
  validateObjectIdParam('id'),
  validateQuery(listIncidentsQuerySchema),
  listWebsiteIncidentsHandler
);
router.get('/:id', validateObjectIdParam('id'), getWebsiteByIdHandler);
router.patch('/:id', validateObjectIdParam('id'), validateBody(updateWebsiteSchema), updateWebsiteHandler);
router.patch('/:id/pause', validateObjectIdParam('id'), pauseWebsiteHandler);
router.patch('/:id/resume', validateObjectIdParam('id'), resumeWebsiteHandler);
router.delete('/:id', validateObjectIdParam('id'), deleteWebsiteHandler);

export default router;
