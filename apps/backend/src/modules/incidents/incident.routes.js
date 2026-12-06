import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateObjectIdParam, validateQuery } from '../../middleware/validate.js';
import { listIncidentsQuerySchema } from './incident.validation.js';
import {
  getIncidentByIdHandler,
  getIncidentStatsHandler,
  listActiveIncidentsHandler,
  listIncidentsHandler,
} from './incident.controller.js';

const router = Router();

router.use(authenticate);

router.get('/active', listActiveIncidentsHandler);
router.get('/stats', getIncidentStatsHandler);
router.get('/', validateQuery(listIncidentsQuerySchema), listIncidentsHandler);
router.get('/:id', validateObjectIdParam('id'), getIncidentByIdHandler);

export default router;
