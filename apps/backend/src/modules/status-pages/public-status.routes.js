import { Router } from 'express';
import { publicStatusRateLimiter } from '../../middleware/rateLimiter.js';
import {
  getPublicIncidentsHandler,
  getPublicStatusByHostHandler,
  getPublicStatusHandler,
  getPublicUptimeHandler,
} from './status-page.controller.js';

const router = Router();

router.use(publicStatusRateLimiter);

router.get('/by-host', getPublicStatusByHostHandler);
router.get('/:slug/incidents', getPublicIncidentsHandler);
router.get('/:slug/uptime', getPublicUptimeHandler);
router.get('/:slug', getPublicStatusHandler);

export default router;
