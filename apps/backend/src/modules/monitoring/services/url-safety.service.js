import dns from 'node:dns/promises';
import net from 'node:net';
import {
  isPublicIpAddress,
  validateAndNormalizeUrl,
} from '../../../utils/urlSafety.js';
import { MONITORING_ERROR_TYPES } from '../monitoring.model.js';
import { MonitoringError } from '../utils/error-classifier.js';

/**
 * Validates a URL and resolves its DNS records, ensuring every resolved IP
 * address is public before returning a pinned IP/family for outbound requests.
 * This prevents DNS rebinding by binding the socket directly to the validated IP.
 */
export async function resolveAndValidateDestination(rawUrl, options = {}) {
  const dnsLookup = options.dnsLookup || dns.lookup;

  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new MonitoringError(
      MONITORING_ERROR_TYPES.INVALID_URL,
      'Invalid URL format'
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new MonitoringError(
      MONITORING_ERROR_TYPES.INVALID_URL,
      'Only HTTP and HTTPS protocols are supported'
    );
  }

  const staticCheck = validateAndNormalizeUrl(parsed.toString());
  if (!staticCheck.valid) {
    throw new MonitoringError(
      MONITORING_ERROR_TYPES.UNSAFE_DESTINATION,
      staticCheck.reason
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const literalIpVersion = net.isIP(hostname);

  if (literalIpVersion !== 0) {
    if (!isPublicIpAddress(hostname)) {
      throw new MonitoringError(
        MONITORING_ERROR_TYPES.UNSAFE_DESTINATION,
        'Destination IP address is not publicly routable'
      );
    }

    return {
      parsedUrl: parsed,
      hostname,
      address: hostname,
      family: literalIpVersion,
    };
  }

  let records;
  try {
    records = await dnsLookup(hostname, { all: true, verbatim: true });
  } catch (error) {
    const code = error?.code || 'ENOTFOUND';
    throw new MonitoringError(
      MONITORING_ERROR_TYPES.DNS_ERROR,
      `DNS lookup failed for host (${code})`
    );
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new MonitoringError(
      MONITORING_ERROR_TYPES.DNS_ERROR,
      'DNS lookup returned no addresses'
    );
  }

  // Fail closed if ANY resolved record points to a non-public/internal IP
  for (const record of records) {
    if (!isPublicIpAddress(record.address)) {
      throw new MonitoringError(
        MONITORING_ERROR_TYPES.UNSAFE_DESTINATION,
        'Resolved DNS address points to a private or restricted network'
      );
    }
  }

  const selected = records[0];

  return {
    parsedUrl: parsed,
    hostname,
    address: selected.address,
    family: selected.family || net.isIP(selected.address),
  };
}
