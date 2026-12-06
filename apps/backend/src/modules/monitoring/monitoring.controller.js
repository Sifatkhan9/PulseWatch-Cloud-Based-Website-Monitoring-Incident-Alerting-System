import { sendResponse } from '../../utils/apiResponse.js';
import {
  getLatestWebsiteCheck,
  getMonitoringStatusForUser,
  getWebsiteCheckHistory,
  triggerManualHealthCheck,
} from './monitoring.service.js';

export async function runManualCheckHandler(req, res, next) {
  try {
    const result = await triggerManualHealthCheck(req.user.id, req.params.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Health check completed',
      data: {
        id: result.id,
        websiteId: result.websiteId,
        status: result.status,
        statusCode: result.statusCode,
        responseTime: result.responseTime,
        errorType: result.errorType,
        errorMessage: result.errorMessage,
        checkedAt: result.checkedAt,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listChecksHandler(req, res, next) {
  try {
    const result = await getWebsiteCheckHistory(req.user.id, req.params.id, req.validatedQuery);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Monitoring check history retrieved successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getLatestCheckHandler(req, res, next) {
  try {
    const check = await getLatestWebsiteCheck(req.user.id, req.params.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: check ? 'Latest monitoring check retrieved' : 'No checks recorded yet',
      data: { check },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getMonitoringStatusHandler(req, res, next) {
  try {
    const status = await getMonitoringStatusForUser(req.user);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Monitoring status retrieved successfully',
      data: status,
    });
  } catch (error) {
    return next(error);
  }
}
