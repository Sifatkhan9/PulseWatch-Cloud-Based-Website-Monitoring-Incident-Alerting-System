import { getSystemHealth } from './health.service.js';
import { sendResponse } from '../../utils/apiResponse.js';

export async function getHealthStatus(_req, res, next) {
  try {
    const health = await getSystemHealth();

    return sendResponse(res, {
      statusCode: health.isHealthy ? 200 : 503,
      success: health.isHealthy,
      message: health.isHealthy
        ? 'PulseWatch API is running'
        : 'PulseWatch API is running with degraded dependencies',
      data: {
        status: health.status,
        database: health.database,
        redis: health.redis,
        uptime: health.uptime,
      },
    });
  } catch (error) {
    return next(error);
  }
}
