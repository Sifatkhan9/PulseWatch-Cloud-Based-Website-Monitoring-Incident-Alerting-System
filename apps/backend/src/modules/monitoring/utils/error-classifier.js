import { MONITORING_ERROR_TYPES } from '../monitoring.model.js';

const MAX_ERROR_MESSAGE_LENGTH = 500;

export function sanitizeErrorMessage(message, fallback = 'Health check failed') {
  const cleaned = String(message || fallback)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return fallback;
  return cleaned.slice(0, MAX_ERROR_MESSAGE_LENGTH);
}

const DNS_ERROR_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'EAI_FAIL',
  'EAI_NONAME',
  'ENODATA',
  'ESERVFAIL',
]);

const CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'ECONNABORTED',
  'EHOSTDOWN',
  'ETIMEDOUT',
]);

const TLS_ERROR_CODES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'HOSTNAME_MISMATCH',
  'ERR_SSL_WRONG_VERSION_NUMBER',
  'ERR_SSL_PROTOCOL_ERROR',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
]);

export function classifyMonitoringError(error) {
  if (!error) {
    return {
      errorType: MONITORING_ERROR_TYPES.UNKNOWN_ERROR,
      errorMessage: 'Unknown monitoring error',
    };
  }

  if (error.errorType && Object.values(MONITORING_ERROR_TYPES).includes(error.errorType)) {
    return {
      errorType: error.errorType,
      errorMessage: sanitizeErrorMessage(error.message),
    };
  }

  const code = String(error.code || '').toUpperCase();
  const name = String(error.name || '');

  if (name === 'AbortError' || code === 'ABORT_ERR' || code === 'ERR_TIMEOUT') {
    return {
      errorType: MONITORING_ERROR_TYPES.TIMEOUT,
      errorMessage: sanitizeErrorMessage(error.message || 'Request timed out'),
    };
  }

  if (DNS_ERROR_CODES.has(code)) {
    return {
      errorType: MONITORING_ERROR_TYPES.DNS_ERROR,
      errorMessage: sanitizeErrorMessage(`DNS resolution failed (${code})`),
    };
  }

  if (TLS_ERROR_CODES.has(code) || code.startsWith('ERR_TLS_') || code.startsWith('ERR_SSL_') || code.startsWith('CERT_')) {
    return {
      errorType: MONITORING_ERROR_TYPES.TLS_ERROR,
      errorMessage: sanitizeErrorMessage(`TLS/SSL verification failed (${code || 'TLS_ERROR'})`),
    };
  }

  if (CONNECTION_ERROR_CODES.has(code)) {
    return {
      errorType: MONITORING_ERROR_TYPES.CONNECTION_ERROR,
      errorMessage: sanitizeErrorMessage(`Connection failed (${code})`),
    };
  }

  return {
    errorType: MONITORING_ERROR_TYPES.UNKNOWN_ERROR,
    errorMessage: sanitizeErrorMessage(error.message || 'Unexpected network error'),
  };
}

export class MonitoringError extends Error {
  constructor(errorType, message) {
    super(message);
    this.name = 'MonitoringError';
    this.errorType = errorType;
  }
}
