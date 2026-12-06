import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateBody, validateObjectIdParam } from '../../middleware/validate.js';
import {
  addStatusPageWebsiteSchema,
  createMaintenanceSchema,
  createStatusPageSchema,
  reorderStatusPageWebsitesSchema,
  updateMaintenanceSchema,
  updateStatusPageSchema,
} from './status-page.validation.js';
import {
  addWebsiteHandler,
  createMaintenanceHandler,
  createStatusPageHandler,
  deleteMaintenanceHandler,
  deleteStatusPageHandler,
  getStatusPageByIdHandler,
  listMaintenancesHandler,
  listStatusPagesHandler,
  publishStatusPageHandler,
  removeWebsiteHandler,
  reorderWebsitesHandler,
  unpublishStatusPageHandler,
  updateMaintenanceHandler,
  updateStatusPageHandler,
  verifyCustomDomainHandler,
} from './status-page.controller.js';

const router = Router();

router.use(authenticate);

router.post('/', validateBody(createStatusPageSchema), createStatusPageHandler);
router.get('/', listStatusPagesHandler);
router.get('/:id', validateObjectIdParam('id'), getStatusPageByIdHandler);
router.patch('/:id', validateObjectIdParam('id'), validateBody(updateStatusPageSchema), updateStatusPageHandler);
router.delete('/:id', validateObjectIdParam('id'), deleteStatusPageHandler);

router.post(
  '/:id/websites',
  validateObjectIdParam('id'),
  validateBody(addStatusPageWebsiteSchema),
  addWebsiteHandler
);
router.patch(
  '/:id/websites/reorder',
  validateObjectIdParam('id'),
  validateBody(reorderStatusPageWebsitesSchema),
  reorderWebsitesHandler
);
router.delete(
  '/:id/websites/:websiteId',
  validateObjectIdParam('id'),
  validateObjectIdParam('websiteId'),
  removeWebsiteHandler
);

router.patch('/:id/publish', validateObjectIdParam('id'), publishStatusPageHandler);
router.patch('/:id/unpublish', validateObjectIdParam('id'), unpublishStatusPageHandler);
router.post('/:id/verify-domain', validateObjectIdParam('id'), verifyCustomDomainHandler);

router.post(
  '/:id/maintenances',
  validateObjectIdParam('id'),
  validateBody(createMaintenanceSchema),
  createMaintenanceHandler
);
router.get('/:id/maintenances', validateObjectIdParam('id'), listMaintenancesHandler);
router.patch(
  '/:id/maintenances/:maintenanceId',
  validateObjectIdParam('id'),
  validateObjectIdParam('maintenanceId'),
  validateBody(updateMaintenanceSchema),
  updateMaintenanceHandler
);
router.delete(
  '/:id/maintenances/:maintenanceId',
  validateObjectIdParam('id'),
  validateObjectIdParam('maintenanceId'),
  deleteMaintenanceHandler
);

export default router;
