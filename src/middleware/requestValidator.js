/**
 * Request validation middleware using Zod
 */

import { formatValidationError } from '../utils/responseFormatter.js';
import { logger } from '../config/logger.js';

/**
 * Validate request body against a Zod schema
 * @param {ZodSchema} schema - Zod schema to validate against
 */
export const validateBody = (schema) => {
  return (req, res, next) => {
    try {
      req.validatedBody = schema.parse(req.body);
      next();
    } catch (error) {
      logger.warn({ error, body: req.body }, 'Request body validation failed');
      return formatValidationError(res, error);
    }
  };
};

/**
 * Validate request query parameters against a Zod schema
 * @param {ZodSchema} schema - Zod schema to validate against
 */
export const validateQuery = (schema) => {
  return (req, res, next) => {
    try {
      req.validatedQuery = schema.parse(req.query);
      next();
    } catch (error) {
      logger.warn({ error, query: req.query }, 'Request query validation failed');
      return formatValidationError(res, error);
    }
  };
};

/**
 * Validate request params against a Zod schema
 * @param {ZodSchema} schema - Zod schema to validate against
 */
export const validateParams = (schema) => {
  return (req, res, next) => {
    try {
      req.validatedParams = schema.parse(req.params);
      next();
    } catch (error) {
      logger.warn({ error, params: req.params }, 'Request params validation failed');
      return formatValidationError(res, error);
    }
  };
};

export default {
  validateBody,
  validateQuery,
  validateParams
};
