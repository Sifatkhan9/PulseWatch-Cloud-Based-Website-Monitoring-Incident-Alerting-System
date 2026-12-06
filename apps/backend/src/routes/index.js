import { Router } from 'express';
import healthRoutes from '../modules/health/health.routes.js';
import authRoutes from '../modules/auth/auth.routes.js';
import websiteRoutes from '../modules/websites/website.routes.js';
import monitoringStatusRoutes from '../modules/monitoring/monitoring-status.routes.js';
import incidentRoutes from '../modules/incidents/incident.routes.js';
import notificationRoutes from '../modules/notifications/notification.routes.js';
import analyticsRoutes from '../modules/analytics/analytics.routes.js';
import statusPageRoutes from '../modules/status-pages/status-page.routes.js';
import publicStatusRoutes from '../modules/status-pages/public-status.routes.js';
import {
  apiMonitorRoutes,
  keywordMonitorRoutes,
  sslMonitorRoutes,
} from '../modules/advanced-monitoring/advanced-monitor.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/websites', websiteRoutes);
router.use('/monitoring', monitoringStatusRoutes);
router.use('/incidents', incidentRoutes);
router.use('/notifications', notificationRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/status-pages', statusPageRoutes);
router.use('/public/status', publicStatusRoutes);
router.use('/ssl-monitors', sslMonitorRoutes);
router.use('/keyword-monitors', keywordMonitorRoutes);
router.use('/api-monitors', apiMonitorRoutes);

export default router;
