/**
 * Feedback routes
 */

import express from 'express';
import { submitFeedback } from '../controllers/feedbackController.js';
import { validateBody } from '../middleware/requestValidator.js';
import { createFeedbackSchema } from '../validators/feedbackValidators.js';
import { feedbackRateLimiter } from '../middleware/security.js';

const router = express.Router();

/**
 * POST /api/v1/feedback
 * Submit user feedback
 * 
 * Rate limit: 5 requests per hour per IP
 * Request body: { category, message, appVersion?, deviceInfo? }
 */
router.post(
  '/feedback',
  feedbackRateLimiter,
  validateBody(createFeedbackSchema),
  submitFeedback
);

export default router;
