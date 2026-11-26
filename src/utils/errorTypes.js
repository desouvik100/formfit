/**
 * Custom error classes for the application
 */

import { ERROR_CODES, HTTP_STATUS } from './constants.js';

/**
 * Base application error
 */
export class AppError extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Validation error - 400
 */
export class ValidationError extends AppError {
  constructor(message, details = null) {
    super(message, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR);
    this.details = details;
  }
}

/**
 * Database error - 503
 */
export class DatabaseError extends AppError {
  constructor(message = 'Database operation failed') {
    super(message, HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.DATABASE_ERROR);
  }
}

/**
 * External API error - 502
 */
export class ExternalAPIError extends AppError {
  constructor(message = 'External service unavailable', service = 'unknown') {
    super(message, HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.EXTERNAL_API_ERROR);
    this.service = service;
  }
}

/**
 * Rate limit error - 429
 */
export class RateLimitError extends AppError {
  constructor(message = 'Too many requests') {
    super(message, HTTP_STATUS.TOO_MANY_REQUESTS, ERROR_CODES.RATE_LIMIT_EXCEEDED);
  }
}

/**
 * Not found error - 404
 */
export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND);
  }
}

/**
 * Invalid purchase error - 400
 */
export class InvalidPurchaseError extends AppError {
  constructor(message = 'Invalid purchase token') {
    super(message, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.INVALID_PURCHASE);
  }
}

/**
 * Maintenance mode error - 503
 */
export class MaintenanceError extends AppError {
  constructor(message = 'Service temporarily unavailable for maintenance') {
    super(message, HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.MAINTENANCE_MODE);
  }
}

/**
 * Feature disabled error - 403
 */
export class FeatureDisabledError extends AppError {
  constructor(message = 'This feature is currently disabled') {
    super(message, HTTP_STATUS.FORBIDDEN, ERROR_CODES.FEATURE_DISABLED);
  }
}
