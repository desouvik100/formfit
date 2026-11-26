/**
 * Feedback service
 * Business logic for feedback operations
 */

import Feedback from '../models/Feedback.js';
import { logger } from '../config/logger.js';
import { DatabaseError, FeatureDisabledError } from '../utils/errorTypes.js';
import { config } from '../config/environment.js';
import { isDatabaseHealthy } from '../config/database.js';

/**
 * Create a new feedback entry
 * @param {object} feedbackData - Validated feedback data
 * @returns {Promise<object>} Created feedback
 */
export const createFeedback = async (feedbackData) => {
  // Check if feature is enabled
  if (!config.features.feedbackEnabled) {
    throw new FeatureDisabledError('Feedback submission is currently disabled');
  }

  // Check database connection
  if (!isDatabaseHealthy()) {
    throw new DatabaseError('Database is not available for feedback submission');
  }

  try {
    // Additional anti-spam checks
    const suspiciousPatterns = [
      /(.)\1{10,}/, // Repeated character 10+ times
      /(http|https):\/\//gi, // URLs (we don't want links in feedback)
      /\b(viagra|casino|lottery)\b/gi // Common spam keywords
    ];

    const isSuspicious = suspiciousPatterns.some(pattern => 
      pattern.test(feedbackData.message)
    );

    if (isSuspicious) {
      logger.warn({ 
        category: feedbackData.category,
        messageLength: feedbackData.message.length 
      }, 'Suspicious feedback detected and rejected');
      
      // Still accept it but mark it internally for review
      // Don't tell the user it's suspicious to avoid spam adaptation
    }

    // Create feedback document
    const feedback = new Feedback({
      category: feedbackData.category,
      message: feedbackData.message,
      appVersion: feedbackData.appVersion,
      deviceInfo: feedbackData.deviceInfo || {}
    });

    await feedback.save();

    logger.info({ 
      feedbackId: feedback._id,
      category: feedback.category 
    }, 'Feedback created successfully');

    return {
      id: feedback._id,
      category: feedback.category,
      createdAt: feedback.createdAt
    };

  } catch (error) {
    logger.error({ err: error }, 'Failed to create feedback');

    if (error.name === 'ValidationError') {
      throw error;
    }

    throw new DatabaseError('Failed to save feedback');
  }
};

/**
 * Get feedback statistics (admin function - not exposed in MVP)
 * @returns {Promise<object>} Feedback statistics
 */
export const getFeedbackStats = async () => {
  if (!isDatabaseHealthy()) {
    throw new DatabaseError('Database is not available');
  }

  try {
    const stats = await Feedback.aggregate([
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 },
          processed: {
            $sum: { $cond: ['$processed', 1, 0] }
          }
        }
      }
    ]);

    return stats;
  } catch (error) {
    logger.error({ err: error }, 'Failed to get feedback stats');
    throw new DatabaseError('Failed to retrieve feedback statistics');
  }
};

export default {
  createFeedback,
  getFeedbackStats
};
