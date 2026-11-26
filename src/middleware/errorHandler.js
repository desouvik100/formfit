/**
 * Centralized error handling middleware
 */

import { logger } from '../config/logger.js';
import { formatError } from '../utils/responseFormatter.js';
import { AppError } from '../utils/errorTypes.js';
import { HTTP_STATUS, ERROR_CODES } from '../utils/constants.js';
import { recordAnalyticsEvent } from '../services/analyticsService.js';

/**
 * Error handler middleware
 * Must be mounted last in the middleware chain
 */
export const errorHandler = (err, req, res, next) => {
  // Log the error
  logger.error({
    err,
    req: {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: req.body
    }
  }, 'Error occurred');

  // If it's an operational error (AppError), send appropriate response
  if (err instanceof AppError) {
    return formatError(
      res,
      err.statusCode,
      err.message,
      err.code,
      err.details
    );
  }

  // Handle Mongoose validation errors
  if (err.name === 'ValidationError') {
    return formatError(
      res,
      HTTP_STATUS.BAD_REQUEST,
      'Validation failed',
      ERROR_CODES.VALIDATION_ERROR,
      err.errors
    );
  }

  // Handle Mongoose CastError (invalid ObjectId)
  if (err.name === 'CastError') {
    return formatError(
      res,
      HTTP_STATUS.BAD_REQUEST,
      'Invalid ID format',
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  // Handle MongoDB duplicate key error
  if (err.code === 11000) {
    return formatError(
      res,
      HTTP_STATUS.CONFLICT,
      'Duplicate entry',
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  // Handle CORS errors
  if (err.message === 'Not allowed by CORS') {
    return formatError(
      res,
      HTTP_STATUS.FORBIDDEN,
      'CORS policy violation',
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  // Default to 500 server error — persist non-blocking error telemetry
  recordAnalyticsEvent({
    category: 'error',
    action: 'backend_unhandled_error',
    label: err?.message || 'Unexpected error',
    platform: 'backend',
    metadata: {
      method: req?.method,
      path: req?.originalUrl || req?.url,
      name: err?.name
    }
  }).catch(() => {});

  return formatError(
    res,
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
    'An unexpected error occurred',
    ERROR_CODES.INTERNAL_ERROR,
    process.env.NODE_ENV === 'development' ? err.stack : undefined
  );
};

/**
 * Async error wrapper
 * Wraps async route handlers to catch errors
 */
export const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

export default errorHandler;
