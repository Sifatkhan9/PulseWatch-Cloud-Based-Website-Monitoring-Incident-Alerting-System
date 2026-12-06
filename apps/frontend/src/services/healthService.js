import { apiClient } from './apiClient.js';

export async function fetchSystemHealth() {
  try {
    const response = await apiClient.get('/health');
    return {
      reachable: true,
      httpStatus: response.status,
      ...response.data,
    };
  } catch (error) {
    if (error.response?.data) {
      return {
        reachable: true,
        httpStatus: error.response.status,
        ...error.response.data,
      };
    }

    return {
      reachable: false,
      httpStatus: null,
      success: false,
      message: 'Unable to reach PulseWatch API',
      timestamp: new Date().toISOString(),
      data: {
        status: 'unreachable',
        database: 'unknown',
        redis: 'unknown',
        uptime: 0,
      },
    };
  }
}
