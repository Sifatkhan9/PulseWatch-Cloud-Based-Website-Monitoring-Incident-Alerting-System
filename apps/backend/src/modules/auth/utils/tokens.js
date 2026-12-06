import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../../config/env.js';

export const REFRESH_COOKIE_NAME = 'pw_refresh_token';

const DURATION_UNITS_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export function parseDurationToMs(ttl) {
  const match = /^(\d+)([smhd])$/i.exec(String(ttl).trim());
  if (!match) {
    throw new Error(`Unsupported duration format: ${ttl}`);
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  return value * DURATION_UNITS_MS[unit];
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateFamilyId() {
  return crypto.randomUUID();
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id || user._id.toString(),
      role: user.role,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: env.ACCESS_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    }
  );
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
  if (payload.type !== 'access' || !payload.sub) {
    throw new Error('Invalid access token type');
  }
  return payload;
}

export function signRefreshToken(user, familyId) {
  return jwt.sign(
    {
      sub: user.id || user._id.toString(),
      familyId,
      type: 'refresh',
    },
    env.JWT_REFRESH_SECRET,
    {
      expiresIn: env.REFRESH_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    }
  );
}

export function verifyRefreshToken(token) {
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET);
  if (payload.type !== 'refresh' || !payload.sub || !payload.familyId) {
    throw new Error('Invalid refresh token type');
  }
  return payload;
}

export function getRefreshTokenExpiresAt() {
  return new Date(Date.now() + parseDurationToMs(env.REFRESH_TOKEN_TTL));
}

export function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
    maxAge: parseDurationToMs(env.REFRESH_TOKEN_TTL),
  };
}

export function getClearRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
  };
}
