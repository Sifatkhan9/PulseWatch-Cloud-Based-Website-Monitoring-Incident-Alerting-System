import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export class AppError extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
  }
}

export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const message = err.isOperational ? err.message : 'Internal server error';

  logger.error('HTTP', `${req.method} ${req.originalUrl} -> ${statusCode}`, err.message);

  res.status(statusCode).json({
    success: false,
    message,
    timestamp: new Date().toISOString(),
    ...(err.details ? { details: err.details } : {}),
    ...(env.NODE_ENV === 'development' && !err.isOperational ? { stack: err.stack } : {}),
  });
}
