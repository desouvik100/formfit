/**
 * Configuration controller
 * Handles HTTP requests for application configuration
 */

import { getConfiguration } from '../services/configService.js';
import { formatSuccess } from '../utils/responseFormatter.js';
import { HTTP_STATUS } from '../utils/constants.js';
import { logger } from '../config/logger.js';

/**
 * Get application configuration
 * GET /api/v1/config
 */
export const getConfig = async (req, res, next) => {
  try {
    logger.debug('Configuration requested');

    const config = getConfiguration();

    return formatSuccess(
      res,
      HTTP_STATUS.OK,
      'Configuration retrieved successfully',
      config
    );

  } catch (error) {
    // Pass to error handler middleware
    next(error);
  }
};

export default {
  getConfig
};
