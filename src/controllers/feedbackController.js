/**
 * Feedback controller
 * Handles HTTP requests for feedback operations
 */

import { createFeedback } from '../services/feedbackService.js';
import { formatSuccess } from '../utils/responseFormatter.js';
import { HTTP_STATUS } from '../utils/constants.js';
import { logger } from '../config/logger.js';

/**
 * Handle feedback submission
 * POST /api/v1/feedback
 */
export const submitFeedback = async (req, res, next) => {
  try {
    // validatedBody comes from validateBody middleware
    const feedbackData = req.validatedBody;

    logger.info({
      category: feedbackData.category,
      hasAppVersion: !!feedbackData.appVersion
    }, 'Processing feedback submission');

    const result = await createFeedback(feedbackData);

    return formatSuccess(
      res,
      HTTP_STATUS.CREATED,
      'Feedback submitted successfully',
      {
        feedbackId: result.id,
        message: 'Thank you for your feedback! We appreciate your input.'
      }
    );

  } catch (error) {
    // Pass to error handler middleware
    next(error);
  }
};

export default {
  submitFeedback
};
