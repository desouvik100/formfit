/**
 * Security middleware configuration
 */

import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from '../config/environment.js';
import { formatRateLimitError } from '../utils/responseFormatter.js';

/**
 * Helmet security headers
 */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
    }
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
});

/**
 * CORS configuration
 */
export const corsMiddleware = cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) {
      return callback(null, true);
    }

    if (config.cors.origins.includes(origin) || config.cors.origins.includes('*')) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Purchase-Token', 'X-Product-Id']
});

/**
 * General API rate limiter
 */
export const apiRateLimiter = rateLimit({
  windowMs: config.rateLimits.api.windowMs,
  max: config.rateLimits.api.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many requests from this IP, please try again later.',
  handler: (req, res) => {
    const retryAfter = Math.ceil(config.rateLimits.api.windowMs / 1000);
    return formatRateLimitError(res, retryAfter);
  }
});

/**
 * Feedback-specific rate limiter
 */
export const feedbackRateLimiter = rateLimit({
  windowMs: config.rateLimits.feedback.windowMs,
  max: config.rateLimits.feedback.max,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message: 'Too many feedback submissions. Please try again later.',
  handler: (req, res) => {
    const retryAfter = Math.ceil(config.rateLimits.feedback.windowMs / 1000);
    return formatRateLimitError(res, retryAfter);
  }
});

/**
 * Premium verification rate limiter
 */
export const premiumRateLimiter = rateLimit({
  windowMs: config.rateLimits.premium.windowMs,
  max: config.rateLimits.premium.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many verification requests. Please try again later.',
  handler: (req, res) => {
    const retryAfter = Math.ceil(config.rateLimits.premium.windowMs / 1000);
    return formatRateLimitError(res, retryAfter);
  }
});

export default {
  securityHeaders,
  corsMiddleware,
  apiRateLimiter,
  feedbackRateLimiter,
  premiumRateLimiter
};
