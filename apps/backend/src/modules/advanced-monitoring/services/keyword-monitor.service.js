import { startResponseTimer } from '../../monitoring/utils/response-time.js';
import {
  classifyMonitoringError,
  MonitoringError,
  sanitizeErrorMessage,
} from '../../monitoring/utils/error-classifier.js';
import {
  ADVANCED_MONITOR_STATUSES,
  KEYWORD_CONDITIONS,
  KEYWORD_MATCH_MODES,
} from '../models/advanced-monitor.model.js';
import { ADVANCED_ERROR_TYPES } from '../models/advanced-check.model.js';
import { executeSecureHttpRequest } from './secure-http.service.js';

export function extractVisibleTextFromHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export async function performKeywordCheck(
  {
    targetUrl,
    timeout = 10000,
    keyword,
    condition = KEYWORD_CONDITIONS.KEYWORD_EXISTS,
    matchMode = KEYWORD_MATCH_MODES.TEXT,
    caseSensitive = false,
    maxResponseSizeBytes = 512 * 1024,
  },
  options = {}
) {
  const stopTimer = startResponseTimer();
  const checkedAt = options.now instanceof Date ? options.now : new Date();

  try {
    if (!keyword || !String(keyword).trim()) {
      throw new MonitoringError(ADVANCED_ERROR_TYPES.UNKNOWN_ERROR, 'Keyword configuration is empty');
    }

    const response = await executeSecureHttpRequest(targetUrl, {
      method: 'GET',
      timeoutMs: Number(timeout) || 10000,
      maxResponseSizeBytes: Number(maxResponseSizeBytes) || 512 * 1024,
      failOnOverflow: true,
      dnsLookup: options.dnsLookup,
      requestExecutor: options.requestExecutor,
    });

    const responseTime = stopTimer();
    const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
    const rawBody = String(response.body || '');

    if (response.statusCode < 200 || response.statusCode >= 400) {
      return {
        status: ADVANCED_MONITOR_STATUSES.FAILED,
        statusCode: response.statusCode,
        responseTime,
        keywordFound: false,
        condition,
        matchMode,
        caseSensitive,
        bytesRead: response.bytesRead || Buffer.byteLength(rawBody, 'utf8'),
        errorType: ADVANCED_ERROR_TYPES.HTTP_ERROR,
        errorMessage: `Unexpected HTTP status ${response.statusCode}`,
        checkedAt,
      };
    }

    const isHtml = contentType.includes('text/html') || /<html[\s>]/i.test(rawBody);
    const searchableText =
      matchMode === KEYWORD_MATCH_MODES.TEXT && isHtml
        ? extractVisibleTextFromHtml(rawBody)
        : rawBody;

    const needle = caseSensitive ? String(keyword) : String(keyword).toLowerCase();
    const haystack = caseSensitive ? searchableText : searchableText.toLowerCase();
    const keywordFound = haystack.length > 0 && haystack.includes(needle);

    if (condition === KEYWORD_CONDITIONS.KEYWORD_EXISTS && !keywordFound) {
      return {
        status: ADVANCED_MONITOR_STATUSES.FAILED,
        statusCode: response.statusCode,
        responseTime,
        keywordFound: false,
        condition,
        matchMode,
        caseSensitive,
        bytesRead: response.bytesRead || Buffer.byteLength(rawBody, 'utf8'),
        errorType: ADVANCED_ERROR_TYPES.KEYWORD_NOT_FOUND,
        errorMessage: `Expected keyword "${String(keyword).slice(0, 80)}" was not found in response`,
        checkedAt,
      };
    }

    if (condition === KEYWORD_CONDITIONS.KEYWORD_MISSING && keywordFound) {
      return {
        status: ADVANCED_MONITOR_STATUSES.FAILED,
        statusCode: response.statusCode,
        responseTime,
        keywordFound: true,
        condition,
        matchMode,
        caseSensitive,
        bytesRead: response.bytesRead || Buffer.byteLength(rawBody, 'utf8'),
        errorType: ADVANCED_ERROR_TYPES.FORBIDDEN_KEYWORD_FOUND,
        errorMessage: `Forbidden keyword "${String(keyword).slice(0, 80)}" was found in response`,
        checkedAt,
      };
    }

    return {
      status: ADVANCED_MONITOR_STATUSES.HEALTHY,
      statusCode: response.statusCode,
      responseTime,
      keywordFound,
      condition,
      matchMode,
      caseSensitive,
      bytesRead: response.bytesRead || Buffer.byteLength(rawBody, 'utf8'),
      errorType: null,
      errorMessage: null,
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
        ? sanitizeErrorMessage(error.message)
        : classifyMonitoringError(error).errorMessage;

    return {
      status: ADVANCED_MONITOR_STATUSES.FAILED,
      statusCode: null,
      responseTime,
      keywordFound: false,
      condition,
      matchMode,
      caseSensitive,
      bytesRead: 0,
      errorType,
      errorMessage,
      checkedAt,
    };
  }
}
