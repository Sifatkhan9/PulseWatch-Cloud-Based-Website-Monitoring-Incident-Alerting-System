import http from 'node:http';
import https from 'node:https';
import { resolveAndValidateDestination } from '../../monitoring/services/url-safety.service.js';
import { isRedirectResponse } from '../../monitoring/services/response-analyzer.service.js';
import { MonitoringError } from '../../monitoring/utils/error-classifier.js';
import { ADVANCED_ERROR_TYPES } from '../models/advanced-check.model.js';

const MAX_REDIRECTS = 5;
const USER_AGENT = 'PulseWatchMonitor/1.0 (+https://pulsewatch.app)';

export function executePinnedRequest(
  destination,
  {
    method = 'GET',
    headers = {},
    body = null,
    timeoutMs = 10000,
    maxResponseSizeBytes = 512 * 1024,
    failOnOverflow = false,
    signal,
  }
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new MonitoringError(ADVANCED_ERROR_TYPES.TIMEOUT, 'Request timed out'));
    }

    const { parsedUrl, hostname, address, family } = destination;
    const isHttps = parsedUrl.protocol === 'https:';
    const transport = isHttps ? https : http;
    const port = parsedUrl.port ? Number(parsedUrl.port) : isHttps ? 443 : 80;
    const requestPath = `${parsedUrl.pathname || '/'}${parsedUrl.search || ''}`;

    let settled = false;
    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    const finishResolve = (val) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };
    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const pinnedLookup = (_host, opts, callback) => {
      const cb = typeof opts === 'function' ? opts : callback;
      if (typeof opts === 'object' && opts !== null && opts.all) {
        return cb(null, [{ address, family }]);
      }
      return cb(null, address, family);
    };

    const bodyBuffer =
      body !== null && body !== undefined && !['GET', 'HEAD'].includes(method)
        ? Buffer.from(String(body), 'utf8')
        : null;

    const finalHeaders = {
      Host: parsedUrl.host,
      'User-Agent': USER_AGENT,
      Accept: '*/*',
      Connection: 'close',
      ...headers,
    };

    if (bodyBuffer && !Object.keys(finalHeaders).some((k) => k.toLowerCase() === 'content-length')) {
      finalHeaders['Content-Length'] = String(bodyBuffer.length);
    }

    const reqOptions = {
      protocol: parsedUrl.protocol,
      hostname,
      port,
      path: requestPath,
      method,
      lookup: pinnedLookup,
      timeout: timeoutMs,
      headers: finalHeaders,
      ...(isHttps
        ? {
            servername: hostname,
            rejectUnauthorized: true,
          }
        : {}),
    };

    const req = transport.request(reqOptions, (res) => {
      const chunks = [];
      let bytesRead = 0;
      let truncated = false;

      res.on('data', (chunk) => {
        if (bytesRead + chunk.length > maxResponseSizeBytes) {
          if (failOnOverflow) {
            res.destroy();
            req.destroy();
            return finishReject(
              new MonitoringError(
                ADVANCED_ERROR_TYPES.RESPONSE_TOO_LARGE,
                `Response body exceeded maximum allowed size of ${maxResponseSizeBytes} bytes`
              )
            );
          }
          const remaining = Math.max(0, maxResponseSizeBytes - bytesRead);
          if (remaining > 0) {
            chunks.push(chunk.subarray(0, remaining));
            bytesRead += remaining;
          }
          truncated = true;
          res.destroy();
          return finishResolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
            bytesRead,
            truncated,
          });
        }

        chunks.push(chunk);
        bytesRead += chunk.length;
      });

      res.on('end', () => {
        finishResolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
          bytesRead,
          truncated,
        });
      });

      res.on('error', (err) => {
        if (!settled) finishReject(err);
      });
    });

    const onAbort = () => {
      req.destroy(
        new MonitoringError(ADVANCED_ERROR_TYPES.TIMEOUT, `Request timed out after ${timeoutMs}ms`)
      );
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    req.on('timeout', () => {
      req.destroy(
        new MonitoringError(ADVANCED_ERROR_TYPES.TIMEOUT, `Request timed out after ${timeoutMs}ms`)
      );
    });

    req.on('error', (err) => {
      finishReject(err);
    });

    if (bodyBuffer) {
      req.write(bodyBuffer);
    }
    req.end();
  });
}

export async function executeSecureHttpRequest(
  initialUrl,
  {
    method = 'GET',
    headers = {},
    body = null,
    timeoutMs = 10000,
    maxResponseSizeBytes = 512 * 1024,
    failOnOverflow = false,
    dnsLookup,
    requestExecutor = executePinnedRequest,
  } = {}
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const visited = new Set();
  let currentUrl = initialUrl;
  let currentMethod = String(method || 'GET').toUpperCase();
  let currentBody = body;
  let redirects = 0;

  try {
    while (true) {
      if (visited.has(currentUrl)) {
        throw new MonitoringError(ADVANCED_ERROR_TYPES.HTTP_ERROR, 'Redirect loop detected');
      }
      visited.add(currentUrl);

      const destination = await resolveAndValidateDestination(currentUrl, { dnsLookup });

      const response = await requestExecutor(destination, {
        method: currentMethod,
        headers,
        body: currentBody,
        timeoutMs,
        maxResponseSizeBytes,
        failOnOverflow,
        signal: controller.signal,
      });

      if (isRedirectResponse(response.statusCode, response.headers)) {
        redirects += 1;
        if (redirects > MAX_REDIRECTS) {
          throw new MonitoringError(
            ADVANCED_ERROR_TYPES.HTTP_ERROR,
            `Maximum redirect limit (${MAX_REDIRECTS}) exceeded`
          );
        }

        let nextUrl;
        try {
          nextUrl = new URL(response.headers.location, destination.parsedUrl).toString();
        } catch {
          throw new MonitoringError(
            ADVANCED_ERROR_TYPES.INVALID_URL,
            'Invalid redirect Location header'
          );
        }

        // Standard 303 redirect switches method to GET and drops body
        if (response.statusCode === 303 && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
          currentMethod = 'GET';
          currentBody = null;
        }

        currentUrl = nextUrl;
        continue;
      }

      return {
        ...response,
        finalUrl: currentUrl,
        redirectsFollowed: redirects,
      };
    }
  } finally {
    clearTimeout(timer);
  }
}
