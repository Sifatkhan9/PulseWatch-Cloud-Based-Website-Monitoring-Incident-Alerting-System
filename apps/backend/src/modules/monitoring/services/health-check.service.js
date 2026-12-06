import http from 'node:http';
import https from 'node:https';
import { Website, WEBSITE_STATUSES } from '../../websites/website.model.js';
import { MonitoringCheck, MONITORING_ERROR_TYPES } from '../monitoring.model.js';
import { evaluateCheckForIncidents } from '../../incidents/incident.service.js';
import { invalidatePublicStatusCacheForWebsite } from '../../status-pages/public-status.service.js';
import { logger } from '../../../utils/logger.js';
import { startResponseTimer } from '../utils/response-time.js';
import { classifyMonitoringError, MonitoringError } from '../utils/error-classifier.js';
import { resolveAndValidateDestination } from './url-safety.service.js';
import { analyzeHttpResponse, isRedirectResponse } from './response-analyzer.service.js';

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 64 * 1024; // 64 KB bounded body read
const MAX_CONCURRENT_CHECKS = 10;
const USER_AGENT = 'PulseWatchMonitor/1.0 (+https://pulsewatch.app)';

let activeChecks = 0;
const waitQueue = [];

function acquireCheckSlot() {
  if (activeChecks < MAX_CONCURRENT_CHECKS) {
    activeChecks += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(resolve);
  });
}

function releaseCheckSlot() {
  if (waitQueue.length > 0) {
    const next = waitQueue.shift();
    next();
  } else {
    activeChecks = Math.max(0, activeChecks - 1);
  }
}

function executePinnedHttpRequest(destination, { method, timeoutMs, signal }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      return reject(new MonitoringError(MONITORING_ERROR_TYPES.TIMEOUT, 'Request timed out'));
    }

    const { parsedUrl, hostname, address, family } = destination;
    const isHttps = parsedUrl.protocol === 'https:';
    const transport = isHttps ? https : http;
    const port = parsedUrl.port ? Number(parsedUrl.port) : isHttps ? 443 : 80;
    const requestPath = `${parsedUrl.pathname || '/'}${parsedUrl.search || ''}`;

    let settled = false;
    const finishResolve = (val) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      resolve(val);
    };
    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      reject(err);
    };

    // Pin DNS lookup directly to the pre-validated IP to prevent DNS rebinding (TOCTOU)
    const pinnedLookup = (_host, opts, callback) => {
      const cb = typeof opts === 'function' ? opts : callback;
      if (typeof opts === 'object' && opts !== null && opts.all) {
        return cb(null, [{ address, family }]);
      }
      return cb(null, address, family);
    };

    const reqOptions = {
      protocol: parsedUrl.protocol,
      hostname,
      port,
      path: requestPath,
      method,
      lookup: pinnedLookup,
      timeout: timeoutMs,
      headers: {
        Host: parsedUrl.host,
        'User-Agent': USER_AGENT,
        Accept: '*/*',
        Connection: 'close',
      },
      ...(isHttps
        ? {
            servername: hostname,
            rejectUnauthorized: true,
          }
        : {}),
    };

    const req = transport.request(reqOptions, (res) => {
      let bytesRead = 0;

      res.on('data', (chunk) => {
        bytesRead += chunk.length;
        if (bytesRead >= MAX_RESPONSE_BYTES) {
          res.destroy();
          finishResolve({
            statusCode: res.statusCode,
            headers: res.headers,
          });
        }
      });

      res.on('end', () => {
        finishResolve({
          statusCode: res.statusCode,
          headers: res.headers,
        });
      });

      res.on('error', (err) => {
        if (!settled) {
          finishReject(err);
        }
      });
    });

    const onAbort = () => {
      req.destroy(new MonitoringError(MONITORING_ERROR_TYPES.TIMEOUT, `Request timed out after ${timeoutMs}ms`));
    };

    signal.addEventListener('abort', onAbort, { once: true });

    req.on('timeout', () => {
      req.destroy(new MonitoringError(MONITORING_ERROR_TYPES.TIMEOUT, `Request timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      finishReject(err);
    });

    req.end();
  });
}

async function executeCheckedRequestWithRedirects(initialUrl, { method, timeoutMs, dnsLookup, requestExecutor }) {
  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  const visitedUrls = new Set();
  let currentUrl = initialUrl;
  let redirectsFollowed = 0;

  try {
    while (true) {
      if (visitedUrls.has(currentUrl)) {
        throw new MonitoringError(
          MONITORING_ERROR_TYPES.HTTP_ERROR,
          'Redirect loop detected'
        );
      }
      visitedUrls.add(currentUrl);

      const destination = await resolveAndValidateDestination(currentUrl, { dnsLookup });

      const response = await requestExecutor(destination, {
        method,
        timeoutMs,
        signal: controller.signal,
      });

      if (isRedirectResponse(response.statusCode, response.headers)) {
        redirectsFollowed += 1;
        if (redirectsFollowed > MAX_REDIRECTS) {
          throw new MonitoringError(
            MONITORING_ERROR_TYPES.HTTP_ERROR,
            `Maximum redirect limit (${MAX_REDIRECTS}) exceeded`
          );
        }

        let nextUrl;
        try {
          nextUrl = new URL(response.headers.location, destination.parsedUrl).toString();
        } catch {
          throw new MonitoringError(
            MONITORING_ERROR_TYPES.INVALID_URL,
            'Invalid redirect Location header'
          );
        }

        currentUrl = nextUrl;
        continue;
      }

      return response;
    }
  } finally {
    clearTimeout(timeoutTimer);
  }
}

/**
 * Core reusable health-check engine entry point.
 * Designed to be invoked both by manual API triggers (Phase 4) and BullMQ
 * background monitoring workers (Phase 5) without rewriting execution logic.
 */
export async function performHealthCheck(website, options = {}) {
  if (!website || !website._id || !website.userId) {
    throw new Error('A valid website document is required to perform a health check');
  }

  if (!website.isActive || website.monitoringEnabled === false) {
    return {
      skipped: true,
      reason: 'Website monitoring is paused or disabled',
      status: WEBSITE_STATUSES.UNKNOWN,
      statusCode: null,
      responseTime: 0,
      errorType: null,
      errorMessage: null,
      checkedAt: new Date(),
    };
  }

  const jobId = options.jobId ? String(options.jobId) : null;

  // Idempotency guard: if a retried BullMQ job already persisted its check, return it safely
  if (jobId) {
    const existingCheck = await MonitoringCheck.findOne({ jobId });
    if (existingCheck) {
      return {
        id: existingCheck._id.toString(),
        websiteId: existingCheck.websiteId.toString(),
        status: existingCheck.status,
        statusCode: existingCheck.statusCode,
        responseTime: existingCheck.responseTime,
        errorType: existingCheck.errorType,
        errorMessage: existingCheck.errorMessage,
        checkedAt: existingCheck.checkedAt.toISOString(),
        duplicate: true,
        websiteUpdated: false,
      };
    }
  }

  const method = String(options.method || 'GET').toUpperCase();
  const timeoutMs = Number(website.timeout) || 10000;
  const requestExecutor = options.requestExecutor || executePinnedHttpRequest;
  const dnsLookup = options.dnsLookup;

  await acquireCheckSlot();
  const stopTimer = startResponseTimer();

  let status = WEBSITE_STATUSES.DOWN;
  let statusCode = null;
  let errorType = null;
  let errorMessage = null;
  let metadata = null;

  try {
    const response = await executeCheckedRequestWithRedirects(website.url, {
      method,
      timeoutMs,
      dnsLookup,
      requestExecutor,
    });

    const analyzed = analyzeHttpResponse({
      statusCode: response.statusCode,
      headers: response.headers,
      expectedStatusCodes: website.expectedStatusCodes,
    });

    status = analyzed.status;
    statusCode = analyzed.statusCode;
    errorType = analyzed.errorType;
    errorMessage = analyzed.errorMessage;
    metadata = analyzed.metadata;
  } catch (error) {
    const classified = classifyMonitoringError(error);
    status = WEBSITE_STATUSES.DOWN;
    statusCode = null;
    errorType = classified.errorType;
    errorMessage = classified.errorMessage;

    logger.warn('Monitoring', `Health check failed for website ${website._id}`, {
      errorType,
      errorMessage,
    });
  } finally {
    releaseCheckSlot();
  }

  const responseTime = stopTimer();
  const checkedAt = options.checkedAt instanceof Date ? options.checkedAt : new Date();

  let checkRecord;
  try {
    checkRecord = await MonitoringCheck.create({
      websiteId: website._id,
      userId: website.userId,
      status,
      statusCode,
      responseTime,
      errorType,
      errorMessage,
      checkedAt,
      jobId,
    });
  } catch (error) {
    if (jobId && error?.code === 11000) {
      const existingCheck = await MonitoringCheck.findOne({ jobId });
      if (existingCheck) {
        return {
          id: existingCheck._id.toString(),
          websiteId: existingCheck.websiteId.toString(),
          status: existingCheck.status,
          statusCode: existingCheck.statusCode,
          responseTime: existingCheck.responseTime,
          errorType: existingCheck.errorType,
          errorMessage: existingCheck.errorMessage,
          checkedAt: existingCheck.checkedAt.toISOString(),
          duplicate: true,
          websiteUpdated: false,
        };
      }
    }
    throw error;
  }

  // Atomic conditional update: never overwrite a paused website or a newer check result
  const updatedWebsite = await Website.findOneAndUpdate(
    {
      _id: website._id,
      isActive: true,
      $or: [
        { lastCheckedAt: null },
        { lastCheckedAt: { $lte: checkedAt } },
      ],
    },
    {
      $set: {
        currentStatus: status,
        lastCheckedAt: checkedAt,
        lastResponseTime: responseTime,
        lastStatusCode: statusCode,
        lastError: errorMessage,
      },
    },
    { new: true }
  );

  const resultPayload = {
    id: checkRecord._id.toString(),
    websiteId: website._id.toString(),
    status,
    statusCode,
    responseTime,
    errorType,
    errorMessage,
    checkedAt: checkedAt.toISOString(),
    metadata,
    websiteUpdated: Boolean(updatedWebsite),
  };

  if (updatedWebsite) {
    try {
      const incidentResult = await evaluateCheckForIncidents({
        website: updatedWebsite,
        check: { ...resultPayload, checkedAt },
        ...(options.incidentThresholds || {}),
      });
      resultPayload.incidentAction = incidentResult?.action || 'none';
    } catch (incidentError) {
      logger.error(
        'Incidents',
        `Incident evaluation error for website ${website._id}`,
        incidentError.message
      );
    }

    await invalidatePublicStatusCacheForWebsite(website._id);
  }

  return resultPayload;
}
