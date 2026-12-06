import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

const allowedOrigin = new URL(env.FRONTEND_URL).origin;

/**
 * Protects cookie-authenticated endpoints (refresh, logout) against cross-site
 * request forgery by enforcing that browser-sent Origin/Referer headers match
 * the configured frontend origin.
 */
export function verifyRequestOrigin(req, _res, next) {
  const origin = req.headers.origin;
  if (origin) {
    if (origin !== allowedOrigin) {
      return next(new AppError('Invalid request origin', 403));
    }
    return next();
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      if (refererOrigin !== allowedOrigin) {
        return next(new AppError('Invalid request origin', 403));
      }
    } catch {
      return next(new AppError('Invalid request origin', 403));
    }
  }

  return next();
}
