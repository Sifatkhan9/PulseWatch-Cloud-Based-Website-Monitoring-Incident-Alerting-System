import net from 'node:net';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.home.arpa',
];

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

function isInCidr(ipInt, baseIp, prefixLength) {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLength === 0 ? 0 : (~0 << (32 - prefixLength)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

const RESTRICTED_IPV4_CIDRS = [
  ['0.0.0.0', 8],       // Current network
  ['10.0.0.0', 8],      // RFC 1918 private
  ['100.64.0.0', 10],   // Carrier-grade NAT
  ['127.0.0.0', 8],     // Loopback
  ['169.254.0.0', 16],  // Link-local & cloud metadata (169.254.169.254)
  ['172.16.0.0', 12],   // RFC 1918 private
  ['192.0.0.0', 24],    // IETF protocol assignments
  ['192.0.2.0', 24],    // TEST-NET-1
  ['192.168.0.0', 16],  // RFC 1918 private
  ['198.18.0.0', 15],   // Benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24],  // TEST-NET-3
  ['224.0.0.0', 4],     // Multicast
  ['240.0.0.0', 4],     // Reserved & broadcast
];

export function isRestrictedIpv4(ip) {
  const ipInt = ipv4ToInt(ip);
  if (ipInt === null) return true;
  return RESTRICTED_IPV4_CIDRS.some(([base, prefix]) => isInCidr(ipInt, base, prefix));
}

function extractMappedIpv4FromIpv6(ip) {
  const lower = ip.toLowerCase();
  if (!lower.startsWith('::ffff:')) return null;

  const tail = lower.slice(7);
  if (net.isIPv4(tail)) {
    return tail;
  }

  // Handle normalized hex form like ::ffff:7f00:1 or ::ffff:a9fe:a9fe
  const hexParts = tail.split(':');
  if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/.test(p))) {
    const high = parseInt(hexParts[0], 16);
    const low = parseInt(hexParts[1], 16);
    return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
  }

  return null;
}

export function isRestrictedIpv6(ip) {
  const lower = ip.toLowerCase();

  if (lower === '::' || lower === '::1') return true;

  const mappedIpv4 = extractMappedIpv4FromIpv6(lower);
  if (mappedIpv4) {
    return isRestrictedIpv4(mappedIpv4);
  }

  // Unique local addresses (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
  const firstHextet = lower.split(':')[0] || '0';
  const value = parseInt(firstHextet, 16);
  if (Number.isNaN(value)) return true;

  if ((value & 0xfe00) === 0xfc00) return true; // fc00::/7
  if ((value & 0xffc0) === 0xfe80) return true; // fe80::/10
  if ((value & 0xff00) === 0xff00) return true; // ff00::/8
  if (lower.startsWith('2001:db8:')) return true; // Documentation

  return false;
}

/**
 * Reusable IP check intended for both registration-time URL validation and
 * Phase 4+ DNS-resolution SSRF/rebinding checks prior to outbound HTTP requests.
 */
export function isPublicIpAddress(ip) {
  const cleaned = String(ip || '').trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(cleaned);
  if (version === 4) return !isRestrictedIpv4(cleaned);
  if (version === 6) return !isRestrictedIpv6(cleaned);
  return false;
}

/**
 * Validates and normalizes a user-supplied monitoring URL without performing
 * any outbound network requests.
 */
export function validateAndNormalizeUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'Website URL is required' };
  }

  if (trimmed.length > 2048) {
    return { valid: false, reason: 'Website URL must be 2048 characters or fewer' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Please provide a valid URL including http:// or https://' };
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return { valid: false, reason: 'Only http:// and https:// URLs are supported' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'URLs must not contain embedded credentials' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    return { valid: false, reason: 'URL must include a valid hostname' };
  }

  const unbracketedHost = hostname.replace(/^\[|\]$/g, '');
  const ipVersion = net.isIP(unbracketedHost);

  if (ipVersion !== 0) {
    if (!isPublicIpAddress(unbracketedHost)) {
      return {
        valid: false,
        reason: 'Private, loopback, link-local, and metadata IP addresses are not allowed',
      };
    }
  } else {
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
    ) {
      return {
        valid: false,
        reason: 'Local, internal, and cloud metadata hostnames are not allowed',
      };
    }

    // Require at least one dot for public domain names (rejects single-label internal hosts)
    if (!hostname.includes('.')) {
      return {
        valid: false,
        reason: 'URL must use a public domain name or public IP address',
      };
    }
  }

  // Strip hash fragments and normalize default ports & trailing root slash
  parsed.hash = '';
  const displayUrl = parsed.toString().replace(/\/$/, '');
  const normalizedUrl = displayUrl.toLowerCase();

  return {
    valid: true,
    url: displayUrl,
    normalizedUrl,
  };
}
