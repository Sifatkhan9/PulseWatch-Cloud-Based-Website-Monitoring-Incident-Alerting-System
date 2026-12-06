import { sendResponse } from '../../utils/apiResponse.js';
import {
  getIncidentDetails,
  getIncidentStats,
  listActiveIncidents,
  listIncidents,
  listWebsiteIncidents,
} from './incident.service.js';

export async function listIncidentsHandler(req, res, next) {
  try {
    const result = await listIncidents(req.user.id, req.validatedQuery);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Incidents retrieved successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listActiveIncidentsHandler(req, res, next) {
  try {
    const items = await listActiveIncidents(req.user.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Active incidents retrieved successfully',
      data: { items, total: items.length },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getIncidentStatsHandler(req, res, next) {
  try {
    const stats = await getIncidentStats(req.user.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Incident statistics retrieved successfully',
      data: { stats },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getIncidentByIdHandler(req, res, next) {
  try {
    const details = await getIncidentDetails(req.user.id, req.params.id);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Incident details retrieved successfully',
      data: details,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listWebsiteIncidentsHandler(req, res, next) {
  try {
    const result = await listWebsiteIncidents(req.user.id, req.params.id, req.validatedQuery);

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Website incidents retrieved successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
