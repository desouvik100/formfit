/**
 * Standardized API response formatting
 */

import { HTTP_STATUS } from './constants.js';

/**
 * Format successful response
 * @param {object} res - Express response object
 * @param {number} statusCode - HTTP status code
 * @param {string} message - Success message
 * @param {object} data - Response data (optional)
 */
export const formatSuccess = (
  res,
  statusCode = HTTP_STATUS.OK,
  message = 'Request completed successfully',
  data = null
) => {
  const response = {
    success: true,
    message
  };

  if (data !== null && data !== undefined) {
    response.data = data;
  }

  return res.status(statusCode).json(response);
};

/**
 * Format error response
 * @param {object} res - Express response object
 * @param {number} statusCode - HTTP status code
 * @param {string} message - Error message
 * @param {string} code - Error code
 * @param {object} details - Additional error details (optional, only in development)
 */
export const formatError = (
  res,
  statusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR,
  message,
  code,
  details = null
) => {
  const response = {
    success: false,
    message,
    code
  };

  // Only include details in development environment
  if (details && process.env.NODE_ENV === 'development') {
    response.details = details;
  }

  return res.status(statusCode).json(response);
};

/**
 * Format validation error from Zod
 * @param {object} res - Express response object
 * @param {object} zodError - Zod validation error
 */
export const formatValidationError = (res, zodError) => {
  const errors = zodError.errors.map(err => ({
    field: err.path.join('.'),
    message: err.message
  }));

  const response = {
    success: false,
    message: 'Validation failed',
    code: 'VALIDATION_ERROR',
    errors
  };

  return res.status(HTTP_STATUS.BAD_REQUEST).json(response);
};

/**
 * Format rate limit error
 * @param {object} res - Express response object
 * @param {number|null} retryAfter - Time until next request is allowed
 * @param {object|null} details - Optional rate-limit context
 */
export const formatRateLimitError = (res, retryAfter = null, details = null) => {
  const response = {
    success: false,
    message: 'Too many requests. Please try again later.',
    code: 'RATE_LIMIT_EXCEEDED'
  };

  if (retryAfter) {
    response.retryAfter = retryAfter;
  }

  if (details) {
    response.details = details;
  }

  return res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json(response);
};
