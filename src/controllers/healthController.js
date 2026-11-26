/**
 * Health check controller
 */

import { formatSuccess } from '../utils/responseFormatter.js';
import { getDatabaseStatus } from '../config/database.js';
import { config } from '../config/environment.js';
import { HTTP_STATUS } from '../utils/constants.js';

/**
 * Handle health check request
 * GET /api/v1/health
 */
export const getHealth = async (req, res) => {
  const healthData = {
    status: 'operational',
    application: config.app.name,
    version: config.app.latestVersion,
    timestamp: new Date().toISOString(),
    database: getDatabaseStatus(),
    environment: config.isProduction ? 'production' : config.env
  };

  return formatSuccess(res, HTTP_STATUS.OK, 'API is healthy', healthData);
};

export default {
  getHealth
};
