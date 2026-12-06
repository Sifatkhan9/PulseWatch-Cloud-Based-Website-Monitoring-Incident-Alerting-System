import crypto from 'node:crypto';
import { env } from '../../../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

const SENSITIVE_HEADER_PATTERNS = [
  /^authorization$/i,
  /^proxy-authorization$/i,
  /^cookie$/i,
  /^set-cookie$/i,
  /^x-api-key$/i,
  /^api-key$/i,
  /^x-auth-token$/i,
  /^x-access-token$/i,
  /^x-secret/i,
  /token/i,
  /secret/i,
  /password/i,
  /credential/i,
  /private-key/i,
];

function deriveKeyBuffer() {
  const configured = String(env.MONITORING_ENCRYPTION_KEY || '').trim();
  const seed = configured || env.JWT_ACCESS_SECRET;
  if (/^[0-9a-fA-F]{64}$/.test(seed)) {
    return Buffer.from(seed, 'hex');
  }
  return crypto.createHash('sha256').update(seed, 'utf8').digest();
}

export function isSensitiveHeaderName(headerName) {
  const normalized = String(headerName || '').trim();
  if (!normalized) return false;
  return SENSITIVE_HEADER_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function encryptSecret(plainText) {
  if (plainText === null || plainText === undefined || plainText === '') {
    return null;
  }
  const key = deriveKeyBuffer();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(String(plainText), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `enc:v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(cipherPayload) {
  if (!cipherPayload || typeof cipherPayload !== 'string') {
    return null;
  }
  if (!cipherPayload.startsWith('enc:v1:')) {
    return cipherPayload;
  }

  const parts = cipherPayload.split(':');
  if (parts.length !== 5) {
    throw new Error('Malformed encrypted secret payload');
  }

  const [, , ivB64, tagB64, dataB64] = parts;
  const key = deriveKeyBuffer();
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function redactSensitiveText(input, maxLength = 300) {
  if (input === null || input === undefined) return null;
  let text = String(input)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Redact bearer tokens, basic auth, API keys, and common secret JSON patterns
  text = text
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/(Basic\s+)[A-Za-z0-9+/]+=*/gi, '$1[REDACTED]')
    .replace(/("(?:password|passwd|secret|token|access_token|refresh_token|api_key|apiKey|authorization|cookie)"\s*:\s*")([^"]*)(")/gi, '$1[REDACTED]$3')
    .replace(/((?:api[_-]?key|token|secret|password)\s*[=:]\s*)([^\s,&;]+)/gi, '$1[REDACTED]');

  return text.slice(0, maxLength);
}
