import { startResponseTimer } from '../../monitoring/utils/response-time.js';
import {
  classifyMonitoringError,
  MonitoringError,
  sanitizeErrorMessage,
} from '../../monitoring/utils/error-classifier.js';
import { ADVANCED_MONITOR_STATUSES } from '../models/advanced-monitor.model.js';
import { ADVANCED_ERROR_TYPES } from '../models/advanced-check.model.js';
import { decryptSecret, redactSensitiveText } from '../utils/crypto.util.js';
import { executeSecureHttpRequest } from './secure-http.service.js';

const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_API_RESPONSE_BYTES = 1024 * 1024; // 1 MB cap

/**
 * Safe dot + bracket JSON path lookup without eval or Function execution.
 * Example paths: "status", "data.items[0].id", "meta.count"
 */
export function resolveSafeJsonPath(data, rawPath) {
  if (data === null || data === undefined || typeof rawPath !== 'string') {
    return { exists: false, value: undefined };
  }

  const segments = [];
  const tokenRegex = /([^.[\]]+)|\[(\d+)\]/g;
  let match;
  while ((match = tokenRegex.exec(rawPath)) !== null) {
    const seg = match[1] !== undefined ? match[1] : Number(match[2]);
    if (typeof seg === 'string' && FORBIDDEN_PATH_SEGMENTS.has(seg)) {
      return { exists: false, value: undefined };
    }
    segments.push(seg);
  }

  if (segments.length === 0) {
    return { exists: false, value: undefined };
  }

  let current = data;
  for (const segment of segments) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return { exists: false, value: undefined };
    }
    if (Array.isArray(current)) {
      const idx = typeof segment === 'number' ? segment : Number(segment);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return { exists: false, value: undefined };
      }
      current = current[idx];
    } else {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) {
        return { exists: false, value: undefined };
      }
      current = current[segment];
    }
  }

  return { exists: true, value: current };
}

export function evaluateJsonAssertion(jsonData, assertion) {
  const { path, operator, expectedValue } = assertion;
  const { exists, value } = resolveSafeJsonPath(jsonData, path);

  let passed = false;
  let message = '';

  switch (operator) {
    case 'exists':
      passed = exists && value !== undefined;
      message = passed ? `Field "${path}" exists` : `Expected field "${path}" to exist`;
      break;
    case 'notExists':
      passed = !exists || value === undefined;
      message = passed ? `Field "${path}" does not exist` : `Expected field "${path}" not to exist`;
      break;
    case 'equals':
      passed = exists && value === expectedValue;
      message = passed
        ? `Field "${path}" equals expected value`
        : `Field "${path}" expected ${JSON.stringify(expectedValue)} but got ${exists ? JSON.stringify(value) : 'undefined'}`;
      break;
    case 'notEquals':
      passed = exists && value !== expectedValue;
      message = passed
        ? `Field "${path}" does not equal ${JSON.stringify(expectedValue)}`
        : `Field "${path}" unexpectedly equaled ${JSON.stringify(expectedValue)}`;
      break;
    case 'contains':
      if (!exists || value === null || value === undefined) {
        passed = false;
      } else if (Array.isArray(value)) {
        passed = value.includes(expectedValue);
      } else {
        passed = String(value).includes(String(expectedValue ?? ''));
      }
      message = passed
        ? `Field "${path}" contains expected value`
        : `Field "${path}" did not contain ${JSON.stringify(expectedValue)}`;
      break;
    case 'greaterThan': {
      const actualNum = Number(value);
      const expectedNum = Number(expectedValue);
      passed = exists && value !== null && value !== '' && Number.isFinite(actualNum) && Number.isFinite(expectedNum) && actualNum > expectedNum;
      message = passed
        ? `Field "${path}" (${actualNum}) > ${expectedNum}`
        : `Field "${path}" expected > ${expectedNum} but got ${exists ? String(value) : 'undefined'}`;
      break;
    }
    case 'lessThan': {
      const actualNum = Number(value);
      const expectedNum = Number(expectedValue);
      passed = exists && value !== null && value !== '' && Number.isFinite(actualNum) && Number.isFinite(expectedNum) && actualNum < expectedNum;
      message = passed
        ? `Field "${path}" (${actualNum}) < ${expectedNum}`
        : `Field "${path}" expected < ${expectedNum} but got ${exists ? String(value) : 'undefined'}`;
      break;
    }
    default:
      passed = false;
      message = `Unsupported assertion operator "${operator}"`;
  }

  return {
    type: 'json_assertion',
    path,
    operator,
    passed,
    message: redactSensitiveText(message, 200),
  };
}

function buildRuntimeHeaders(apiConfig) {
  const headers = {};
  if (apiConfig.contentType && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(apiConfig.method)) {
    headers['Content-Type'] = apiConfig.contentType;
  }

  const storedHeaders = Array.isArray(apiConfig.headers) ? apiConfig.headers : [];
  for (const h of storedHeaders) {
    if (!h?.name) continue;
    const rawVal = h.encryptedValue ? decryptSecret(h.encryptedValue) : h.value;
    if (rawVal !== null && rawVal !== undefined) {
      headers[h.name] = String(rawVal);
    }
  }
  return headers;
}

export async function performApiCheck(
  {
    targetUrl,
    timeout = 10000,
    apiConfig = {},
  },
  options = {}
) {
  const stopTimer = startResponseTimer();
  const checkedAt = options.now instanceof Date ? options.now : new Date();
  const method = String(apiConfig.method || 'GET').toUpperCase();
  const expectedStatusCodes =
    Array.isArray(apiConfig.expectedStatusCodes) && apiConfig.expectedStatusCodes.length > 0
      ? apiConfig.expectedStatusCodes
      : [200];
  const expectedContentType = apiConfig.expectedContentType
    ? String(apiConfig.expectedContentType).toLowerCase()
    : null;
  const responseTimeThresholdMs =
    apiConfig.responseTimeThresholdMs != null ? Number(apiConfig.responseTimeThresholdMs) : null;
  const assertions = Array.isArray(apiConfig.assertions) ? apiConfig.assertions : [];

  const validationResults = [];

  try {
    const runtimeHeaders = buildRuntimeHeaders(apiConfig);
    const runtimeBody = apiConfig.encryptedRequestBody
      ? decryptSecret(apiConfig.encryptedRequestBody)
      : null;

    const response = await executeSecureHttpRequest(targetUrl, {
      method,
      headers: runtimeHeaders,
      body: runtimeBody,
      timeoutMs: Number(timeout) || 10000,
      maxResponseSizeBytes: MAX_API_RESPONSE_BYTES,
      failOnOverflow: false,
      dnsLookup: options.dnsLookup,
      requestExecutor: options.requestExecutor,
    });

    const responseTime = stopTimer();
    const responseContentType = String(response.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase() || null;

    // 1. Expected HTTP status validation
    const statusOk = expectedStatusCodes.includes(response.statusCode);
    validationResults.push({
      type: 'status_code',
      passed: statusOk,
      message: statusOk
        ? `HTTP ${response.statusCode} matched expected status codes`
        : `HTTP ${response.statusCode} did not match expected [${expectedStatusCodes.join(', ')}]`,
    });

    let primaryErrorType = statusOk ? null : ADVANCED_ERROR_TYPES.HTTP_ERROR;
    let primaryErrorMessage = statusOk
      ? null
      : `Unexpected HTTP status ${response.statusCode}`;

    // 2. Response content-type validation
    if (expectedContentType) {
      const ctOk = Boolean(responseContentType && responseContentType.includes(expectedContentType));
      validationResults.push({
        type: 'content_type',
        passed: ctOk,
        message: ctOk
          ? `Content-Type "${responseContentType}" matched "${expectedContentType}"`
          : `Expected Content-Type "${expectedContentType}", received "${responseContentType || 'none'}"`,
      });
      if (!ctOk && !primaryErrorType) {
        primaryErrorType = ADVANCED_ERROR_TYPES.CONTENT_TYPE_MISMATCH;
        primaryErrorMessage = `Unexpected Content-Type "${responseContentType || 'none'}"`;
      }
    }

    // 3. Response-time threshold validation
    if (responseTimeThresholdMs !== null && Number.isFinite(responseTimeThresholdMs)) {
      const timeOk = responseTime <= responseTimeThresholdMs;
      validationResults.push({
        type: 'response_time',
        passed: timeOk,
        message: timeOk
          ? `Response time ${responseTime}ms within ${responseTimeThresholdMs}ms threshold`
          : `Response time ${responseTime}ms exceeded ${responseTimeThresholdMs}ms threshold`,
      });
      if (!timeOk && !primaryErrorType) {
        primaryErrorType = ADVANCED_ERROR_TYPES.RESPONSE_TIME_EXCEEDED;
        primaryErrorMessage = `Response time ${responseTime}ms exceeded threshold of ${responseTimeThresholdMs}ms`;
      }
    }

    // 4. JSON parsing & assertions
    const expectsJson =
      assertions.length > 0 ||
      Boolean(expectedContentType && expectedContentType.includes('json'));

    if (expectsJson) {
      let parsedJson = null;
      let jsonValid = false;
      try {
        parsedJson = JSON.parse(response.body || '');
        jsonValid = true;
      } catch {
        jsonValid = false;
      }

      validationResults.push({
        type: 'json_parse',
        passed: jsonValid,
        message: jsonValid ? 'Valid JSON response parsed' : 'Response body is not valid JSON',
      });

      if (!jsonValid) {
        if (!primaryErrorType) {
          primaryErrorType = ADVANCED_ERROR_TYPES.INVALID_JSON;
          primaryErrorMessage = 'Response body is not valid JSON';
        }
      } else {
        for (const assertion of assertions) {
          const evalResult = evaluateJsonAssertion(parsedJson, assertion);
          validationResults.push(evalResult);
          if (!evalResult.passed && !primaryErrorType) {
            primaryErrorType = ADVANCED_ERROR_TYPES.ASSERTION_FAILED;
            primaryErrorMessage = evalResult.message;
          }
        }
      }
    }

    const allPassed = validationResults.every((r) => r.passed);

    return {
      status: allPassed ? ADVANCED_MONITOR_STATUSES.HEALTHY : ADVANCED_MONITOR_STATUSES.FAILED,
      statusCode: response.statusCode,
      responseTime,
      contentType: responseContentType,
      validationResults,
      errorType: allPassed ? null : primaryErrorType,
      errorMessage: allPassed ? null : redactSensitiveText(primaryErrorMessage, 300),
      checkedAt,
    };
  } catch (error) {
    const responseTime = stopTimer();
    const errorType =
      error instanceof MonitoringError
        ? error.errorType
        : classifyMonitoringError(error).errorType;
    const errorMessage =
      error instanceof MonitoringError
        ? redactSensitiveText(sanitizeErrorMessage(error.message), 300)
        : redactSensitiveText(classifyMonitoringError(error).errorMessage, 300);

    return {
      status: ADVANCED_MONITOR_STATUSES.FAILED,
      statusCode: null,
      responseTime,
      contentType: null,
      validationResults: [
        {
          type: 'connection',
          passed: false,
          message: errorMessage,
        },
      ],
      errorType,
      errorMessage,
      checkedAt,
    };
  }
}
