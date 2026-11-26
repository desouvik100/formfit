/**
 * Configuration routes
 */

import express from 'express';
import { getConfig } from '../controllers/configController.js';
import rateLimit from 'express-rate-limit';
import { config } from '../config/environment.js';
import { formatRateLimitError } from '../utils/responseFormatter.js';

const router = express.Router();

// Config-specific rate limiter (30 requests per minute)
const configRateLimiter = rateLimit({
  windowMs: 60000, // 1 minute
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many configuration requests. Please try again later.',
  handler: (req, res) => {
    return formatRateLimitError(res, 60);
  }
});

/**
 * GET /api/v1/config
 * Get application configuration
 * 
 * Rate limit: 30 requests per minute per IP
 */
router.get('/config', configRateLimiter, getConfig);

export default router;
