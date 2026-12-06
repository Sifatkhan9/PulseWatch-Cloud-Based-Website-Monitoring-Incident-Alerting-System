import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { getMonitoringStatusHandler } from './monitoring.controller.js';

const router = Router();

router.use(authenticate);

router.get('/status', getMonitoringStatusHandler);

export default router;
