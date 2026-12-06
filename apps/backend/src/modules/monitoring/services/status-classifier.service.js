import { WEBSITE_STATUSES } from '../../websites/website.model.js';
import { MONITORING_ERROR_TYPES } from '../monitoring.model.js';

export function isStatusCodeExpected(statusCode, expectedStatusCodes) {
  if (!Number.isInteger(statusCode)) {
    return false;
  }

  if (Array.isArray(expectedStatusCodes) && expectedStatusCodes.length > 0) {
    return expectedStatusCodes.includes(statusCode);
  }

  // Default healthy range: 200-299
  return statusCode >= 200 && statusCode <= 299;
}

export function classifyHttpStatus(statusCode, expectedStatusCodes) {
  if (isStatusCodeExpected(statusCode, expectedStatusCodes)) {
    return {
      status: WEBSITE_STATUSES.UP,
      isSuccess: true,
      errorType: null,
      errorMessage: null,
    };
  }

  const expectedLabel =
    Array.isArray(expectedStatusCodes) && expectedStatusCodes.length > 0
      ? expectedStatusCodes.join(', ')
      : '200-299';

  return {
    status: WEBSITE_STATUSES.DOWN,
    isSuccess: false,
    errorType: MONITORING_ERROR_TYPES.HTTP_ERROR,
    errorMessage: `Unexpected HTTP status ${statusCode} (expected ${expectedLabel})`,
  };
}
