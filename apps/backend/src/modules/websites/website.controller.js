import { sendResponse } from '../../utils/apiResponse.js';
import {
  createWebsite,
  deleteWebsite,
  getWebsiteById,
  getWebsiteStats,
  listWebsites,
  setWebsiteActiveState,
  updateWebsite,
} from './website.service.js';

export async function createWebsiteHandler(req, res, next) {
  try {
    const website = await createWebsite(req.user.id, req.body);

    return sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Website created successfully',
      data: { website },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listWebsitesHandler(req, res, next) {
  try {
    const result = await listWebsites(req.user.id, req.validatedQuery);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Websites retrieved successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getWebsiteStatsHandler(req, res, next) {
  try {
    const stats = await getWebsiteStats(req.user.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website statistics retrieved successfully',
      data: { stats },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getWebsiteByIdHandler(req, res, next) {
  try {
    const website = await getWebsiteById(req.user.id, req.params.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website retrieved successfully',
      data: { website },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateWebsiteHandler(req, res, next) {
  try {
    const website = await updateWebsite(req.user.id, req.params.id, req.body);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website updated successfully',
      data: { website },
    });
  } catch (error) {
    return next(error);
  }
}

export async function pauseWebsiteHandler(req, res, next) {
  try {
    const website = await setWebsiteActiveState(req.user.id, req.params.id, false);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website monitoring paused',
      data: { website },
    });
  } catch (error) {
    return next(error);
  }
}

export async function resumeWebsiteHandler(req, res, next) {
  try {
    const website = await setWebsiteActiveState(req.user.id, req.params.id, true);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website monitoring resumed',
      data: { website },
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteWebsiteHandler(req, res, next) {
  try {
    const result = await deleteWebsite(req.user.id, req.params.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website deleted successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
