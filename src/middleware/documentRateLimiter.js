/**
 * Document Conversion Rate Limiters
 */

import rateLimit from 'express-rate-limit';
import { formatRateLimitError } from '../utils/responseFormatter.js';

/**
 * Rate limiter for document conversions
 * Free tier: 3 conversions per hour
 * Premium tier: 10 conversions per hour
 */
export const conversionRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: async (req) => {
    if (process.env.NODE_ENV !== 'production') {
      return 60;
    }
    const isPremium = req.user?.isPremium || false;
    return isPremium ? 10 : 6;
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message: 'Conversion rate limit exceeded. Free tier: 3/hour, Premium: 10/hour.',
  handler: (req, res) => {
    const isPremium = req.user?.isPremium || false;
    const retryAfter = 3600; // 1 hour
    
    return formatRateLimitError(res, retryAfter, {
      limit: isPremium ? 10 : 3,
      windowMs: 3600000,
      isPremium
    });
  }
});

/**
 * Rate limiter for job status checks
 * Allow more frequent polling
 */
export const jobStatusRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many status check requests.',
  handler: (req, res) => {
    return formatRateLimitError(res, 60);
  }
});

/**
 * Rate limiter for file downloads
 */
export const downloadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 downloads per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many download requests.',
  handler: (req, res) => {
    return formatRateLimitError(res, 900); // 15 minutes
  }
});

export default {
  conversionRateLimiter,
  jobStatusRateLimiter,
  downloadRateLimiter
};
