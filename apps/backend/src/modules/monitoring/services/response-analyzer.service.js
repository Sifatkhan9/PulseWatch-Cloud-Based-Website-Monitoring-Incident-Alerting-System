import { classifyHttpStatus } from './status-classifier.service.js';

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

export function isRedirectResponse(statusCode, headers) {
  return REDIRECT_STATUS_CODES.has(statusCode) && Boolean(headers?.location);
}

export function analyzeHttpResponse({ statusCode, headers, expectedStatusCodes }) {
  const classification = classifyHttpStatus(statusCode, expectedStatusCodes);

  // Only keep minimal non-sensitive metadata (never store cookies, auth headers, or tokens)
  const safeMetadata = {
    contentType: headers?.['content-type']
      ? String(headers['content-type']).split(';')[0].trim().slice(0, 128)
      : null,
    contentLength:
      headers?.['content-length'] && !Number.isNaN(Number(headers['content-length']))
        ? Number(headers['content-length'])
        : null,
  };

  return {
    status: classification.status,
    isSuccess: classification.isSuccess,
    statusCode,
    errorType: classification.errorType,
    errorMessage: classification.errorMessage,
    metadata: safeMetadata,
  };
}
