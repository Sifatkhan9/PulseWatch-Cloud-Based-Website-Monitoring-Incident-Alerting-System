import tls from 'node:tls';
import { resolveAndValidateDestination } from '../../monitoring/services/url-safety.service.js';
import { startResponseTimer } from '../../monitoring/utils/response-time.js';
import {
  classifyMonitoringError,
  MonitoringError,
  sanitizeErrorMessage,
} from '../../monitoring/utils/error-classifier.js';
import { ADVANCED_MONITOR_STATUSES } from '../models/advanced-monitor.model.js';
import { ADVANCED_ERROR_TYPES } from '../models/advanced-check.model.js';

function formatIssuer(issuerObj) {
  if (!issuerObj || typeof issuerObj !== 'object') return null;
  if (typeof issuerObj === 'string') return issuerObj.slice(0, 200);
  const parts = [issuerObj.O, issuerObj.CN, issuerObj.OU, issuerObj.C]
    .filter(Boolean)
    .map((part) => String(part).trim());
  return parts.length > 0 ? parts.join(' / ').slice(0, 200) : null;
}

function defaultTlsConnector(destination, { timeoutMs }) {
  return new Promise((resolve, reject) => {
    const { parsedUrl, hostname, address } = destination;
    const port = parsedUrl.port ? Number(parsedUrl.port) : 443;

    let settled = false;
    const finishResolve = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };

    // Never disable TLS validation; pin IP to prevent DNS rebinding while preserving SNI and hostname checks
    const socket = tls.connect({
      host: address,
      port,
      servername: hostname,
      rejectUnauthorized: true,
      checkServerIdentity: (serverHost, cert) => tls.checkServerIdentity(hostname || serverHost, cert),
    });

    const timer = setTimeout(() => {
      socket.destroy();
      finishReject(
        new MonitoringError(
          ADVANCED_ERROR_TYPES.TIMEOUT,
          `SSL handshake timed out after ${timeoutMs}ms`
        )
      );
    }, timeoutMs);

    socket.once('secureConnect', () => {
      try {
        const authorized = socket.authorized;
        const authorizationError = socket.authorizationError || null;
        const cert = socket.getPeerCertificate(true);
        socket.end();

        if (!authorized) {
          return finishReject(
            new MonitoringError(
              ADVANCED_ERROR_TYPES.TLS_ERROR,
              `TLS certificate validation failed (${authorizationError || 'UNAUTHORIZED'})`
            )
          );
        }

        if (!cert || Object.keys(cert).length === 0) {
          return finishReject(
            new MonitoringError(
              ADVANCED_ERROR_TYPES.TLS_ERROR,
              'Peer did not present an SSL certificate'
            )
          );
        }

        finishResolve({
          authorized,
          cert,
        });
      } catch (err) {
        socket.destroy();
        finishReject(err);
      }
    });

    socket.once('error', (err) => {
      socket.destroy();
      finishReject(err);
    });
  });
}

function mapTlsError(error) {
  if (error instanceof MonitoringError) {
    return {
      errorType: error.errorType,
      errorMessage: sanitizeErrorMessage(error.message, 'SSL check failed'),
    };
  }

  const code = String(error?.code || '').toUpperCase();
  if (code === 'CERT_HAS_EXPIRED') {
    return {
      errorType: ADVANCED_ERROR_TYPES.CERT_EXPIRED,
      errorMessage: 'SSL certificate has expired',
    };
  }
  if (code === 'CERT_NOT_YET_VALID') {
    return {
      errorType: ADVANCED_ERROR_TYPES.CERT_NOT_YET_VALID,
      errorMessage: 'SSL certificate is not yet valid',
    };
  }
  if (code === 'ERR_TLS_CERT_ALTNAME_INVALID' || code === 'HOSTNAME_MISMATCH') {
    return {
      errorType: ADVANCED_ERROR_TYPES.HOSTNAME_MISMATCH,
      errorMessage: 'SSL certificate hostname does not match target domain',
    };
  }

  const classified = classifyMonitoringError(error);
  return {
    errorType: classified.errorType,
    errorMessage: classified.errorMessage,
  };
}

/**
 * Performs a secure, SSRF-protected SSL certificate check.
 */
export async function performSslCheck(
  {
    targetUrl,
    timeout = 10000,
    warningThresholdsDays = [30, 14, 7],
  },
  options = {}
) {
  const stopTimer = startResponseTimer();
  const checkedAt = options.now instanceof Date ? options.now : new Date();
  const tlsConnector = options.tlsConnector || defaultTlsConnector;
  const dnsLookup = options.dnsLookup;

  let hostname = null;

  try {
    let parsed;
    try {
      parsed = new URL(String(targetUrl || '').trim());
    } catch {
      throw new MonitoringError(ADVANCED_ERROR_TYPES.INVALID_URL, 'Invalid target URL');
    }

    if (parsed.protocol !== 'https:') {
      throw new MonitoringError(
        ADVANCED_ERROR_TYPES.INVALID_URL,
        'SSL monitoring requires an HTTPS URL'
      );
    }

    const destination = await resolveAndValidateDestination(parsed.toString(), { dnsLookup });
    hostname = destination.hostname;

    const { cert } = await tlsConnector(destination, { timeoutMs: Number(timeout) || 10000 });

    const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
    const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
    const issuer = formatIssuer(cert.issuer);

    if (!validFrom || Number.isNaN(validFrom.getTime()) || !validTo || Number.isNaN(validTo.getTime())) {
      throw new MonitoringError(
        ADVANCED_ERROR_TYPES.TLS_ERROR,
        'Certificate validity dates are missing or unreadable'
      );
    }

    const msRemaining = validTo.getTime() - checkedAt.getTime();
    const daysRemaining = Math.floor(msRemaining / (24 * 60 * 60 * 1000));
    const responseTime = stopTimer();

    if (checkedAt.getTime() < validFrom.getTime()) {
      return {
        status: ADVANCED_MONITOR_STATUSES.FAILED,
        hostname,
        issuer,
        validFrom: validFrom.toISOString(),
        validTo: validTo.toISOString(),
        daysRemaining,
        warningThresholdTriggered: null,
        errorType: ADVANCED_ERROR_TYPES.CERT_NOT_YET_VALID,
        errorMessage: 'SSL certificate is not yet valid',
        responseTime,
        checkedAt,
      };
    }

    if (msRemaining <= 0) {
      return {
        status: ADVANCED_MONITOR_STATUSES.FAILED,
        hostname,
        issuer,
        validFrom: validFrom.toISOString(),
        validTo: validTo.toISOString(),
        daysRemaining,
        warningThresholdTriggered: null,
        errorType: ADVANCED_ERROR_TYPES.CERT_EXPIRED,
        errorMessage: `SSL certificate expired ${Math.abs(daysRemaining)} day(s) ago`,
        responseTime,
        checkedAt,
      };
    }

    // Check warning thresholds (sorted ascending so we report the tightest triggered threshold)
    const sortedThresholds = [...new Set(warningThresholdsDays || [30, 14, 7])]
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);

    const triggeredThreshold = sortedThresholds.find((threshold) => daysRemaining <= threshold) ?? null;

    if (triggeredThreshold !== null) {
      return {
        status: ADVANCED_MONITOR_STATUSES.WARNING,
        hostname,
        issuer,
        validFrom: validFrom.toISOString(),
        validTo: validTo.toISOString(),
        daysRemaining,
        warningThresholdTriggered: triggeredThreshold,
        errorType: ADVANCED_ERROR_TYPES.CERT_EXPIRING_SOON,
        errorMessage: `SSL certificate expires in ${daysRemaining} day(s) (threshold: ${triggeredThreshold} days)`,
        responseTime,
        checkedAt,
      };
    }

    return {
      status: ADVANCED_MONITOR_STATUSES.HEALTHY,
      hostname,
      issuer,
      validFrom: validFrom.toISOString(),
      validTo: validTo.toISOString(),
      daysRemaining,
      warningThresholdTriggered: null,
      errorType: null,
      errorMessage: null,
      responseTime,
      checkedAt,
    };
  } catch (error) {
    const responseTime = stopTimer();
    const mapped = mapTlsError(error);
    return {
      status: ADVANCED_MONITOR_STATUSES.FAILED,
      hostname,
      issuer: null,
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      warningThresholdTriggered: null,
      errorType: mapped.errorType,
      errorMessage: mapped.errorMessage,
      responseTime,
      checkedAt,
    };
  }
}
