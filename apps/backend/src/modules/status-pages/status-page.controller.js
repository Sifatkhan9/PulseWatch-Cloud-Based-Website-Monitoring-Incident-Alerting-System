import { sendResponse } from '../../utils/apiResponse.js';
import {
  addWebsiteToStatusPage,
  createMaintenance,
  createStatusPage,
  deleteMaintenance,
  deleteStatusPage,
  getStatusPageById,
  listMaintenances,
  listStatusPages,
  removeWebsiteFromStatusPage,
  reorderStatusPageWebsites,
  setStatusPagePublished,
  updateMaintenance,
  updateStatusPage,
  verifyStatusPageCustomDomain,
} from './status-page.service.js';
import {
  getPublicStatusIncidents,
  getPublicStatusPageBySlug,
  getPublicStatusUptime,
  resolveVerifiedCustomDomain,
} from './public-status.service.js';

// --- Authenticated Management Handlers ---

export async function createStatusPageHandler(req, res, next) {
  try {
    const statusPage = await createStatusPage(req.user.id, req.body);
    return sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Status page created successfully',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listStatusPagesHandler(req, res, next) {
  try {
    const items = await listStatusPages(req.user.id);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Status pages retrieved successfully',
      data: { items, total: items.length },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getStatusPageByIdHandler(req, res, next) {
  try {
    const statusPage = await getStatusPageById(req.user.id, req.params.id);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Status page retrieved successfully',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateStatusPageHandler(req, res, next) {
  try {
    const statusPage = await updateStatusPage(req.user.id, req.params.id, req.body);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Status page updated successfully',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteStatusPageHandler(req, res, next) {
  try {
    const result = await deleteStatusPage(req.user.id, req.params.id);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Status page deleted successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function addWebsiteHandler(req, res, next) {
  try {
    const statusPage = await addWebsiteToStatusPage(req.user.id, req.params.id, req.body);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website added to status page',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeWebsiteHandler(req, res, next) {
  try {
    const statusPage = await removeWebsiteFromStatusPage(
      req.user.id,
      req.params.id,
      req.params.websiteId
    );
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website removed from status page',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function reorderWebsitesHandler(req, res, next) {
  try {
    const statusPage = await reorderStatusPageWebsites(
      req.user.id,
      req.params.id,
      req.body.websiteIds
    );
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Status page services reordered',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function publishStatusPageHandler(req, res, next) {
  try {
    const statusPage = await setStatusPagePublished(req.user.id, req.params.id, true);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Status page published',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function unpublishStatusPageHandler(req, res, next) {
  try {
    const statusPage = await setStatusPagePublished(req.user.id, req.params.id, false);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Status page unpublished',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function verifyCustomDomainHandler(req, res, next) {
  try {
    const statusPage = await verifyStatusPageCustomDomain(req.user.id, req.params.id);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Custom domain verified successfully',
      data: { statusPage },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createMaintenanceHandler(req, res, next) {
  try {
    const maintenance = await createMaintenance(req.user.id, req.params.id, req.body);
    return sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Maintenance announcement created',
      data: { maintenance },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listMaintenancesHandler(req, res, next) {
  try {
    const items = await listMaintenances(req.user.id, req.params.id);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Maintenance announcements retrieved',
      data: { items, total: items.length },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateMaintenanceHandler(req, res, next) {
  try {
    const maintenance = await updateMaintenance(
      req.user.id,
      req.params.id,
      req.params.maintenanceId,
      req.body
    );
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Maintenance announcement updated',
      data: { maintenance },
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteMaintenanceHandler(req, res, next) {
  try {
    const result = await deleteMaintenance(
      req.user.id,
      req.params.id,
      req.params.maintenanceId
    );
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Maintenance announcement deleted',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

// --- Public Unauthenticated Handlers ---

export async function getPublicStatusHandler(req, res, next) {
  try {
    const data = await getPublicStatusPageBySlug(req.params.slug);
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=30');
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Public status retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getPublicIncidentsHandler(req, res, next) {
  try {
    const data = await getPublicStatusIncidents(req.params.slug);
    res.setHeader('Cache-Control', 'public, max-age=30');
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Public incidents retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getPublicUptimeHandler(req, res, next) {
  try {
    const data = await getPublicStatusUptime(req.params.slug);
    res.setHeader('Cache-Control', 'public, max-age=30');
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Public uptime history retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getPublicStatusByHostHandler(req, res, next) {
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const data = await resolveVerifiedCustomDomain(host);
    res.setHeader('Cache-Control', 'public, max-age=30');
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Custom domain status retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}
