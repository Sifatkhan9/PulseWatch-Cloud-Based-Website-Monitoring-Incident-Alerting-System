import { sendResponse } from '../../utils/apiResponse.js';
import {
  compareWebsitesAnalytics,
  getAnalyticsOverview,
  getWebsiteAnalytics,
  getWebsiteIncidentAnalytics,
  getWebsiteResponseTimeAnalytics,
  getWebsiteUptimeAnalytics,
  streamAnalyticsCsvReport,
} from './analytics.service.js';
import { getAdvancedMonitoringAnalytics } from '../advanced-monitoring/services/advanced-analytics.service.js';

export async function getOverviewHandler(req, res, next) {
  try {
    const data = await getAnalyticsOverview(req.user.id, req.validatedQuery);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Analytics overview retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getWebsiteAnalyticsHandler(req, res, next) {
  try {
    const data = await getWebsiteAnalytics(req.user.id, req.params.id, req.validatedQuery);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website analytics retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getWebsiteUptimeHandler(req, res, next) {
  try {
    const data = await getWebsiteUptimeAnalytics(req.user.id, req.params.id, req.validatedQuery);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website uptime analytics retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getWebsiteResponseTimesHandler(req, res, next) {
  try {
    const data = await getWebsiteResponseTimeAnalytics(
      req.user.id,
      req.params.id,
      req.validatedQuery
    );
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website response-time analytics retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getWebsiteIncidentsHandler(req, res, next) {
  try {
    const data = await getWebsiteIncidentAnalytics(req.user.id, req.params.id, req.validatedQuery);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website incident analytics retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function compareWebsitesHandler(req, res, next) {
  try {
    const data = await compareWebsitesAnalytics(req.user.id, req.validatedQuery);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website comparison retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function exportAnalyticsCsvHandler(req, res, next) {
  try {
    await streamAnalyticsCsvReport(req.user.id, req.validatedQuery, res);
  } catch (error) {
    return next(error);
  }
}

export async function getAdvancedAnalyticsHandler(req, res, next) {
  try {
    const data = await getAdvancedMonitoringAnalytics(req.user.id, req.validatedQuery);
    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Advanced monitoring analytics retrieved successfully',
      data,
    });
  } catch (error) {
    return next(error);
  }
}
