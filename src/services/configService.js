/**
 * Configuration service
 * Provides application configuration, feature flags, and limits
 */

import { logger } from '../config/logger.js';
import { getAppConfig } from '../config/appConfig.js';
import { CACHE_TTL } from '../utils/constants.js';

// In-memory cache
let cachedConfig = null;
let cacheTimestamp = null;

/**
 * Get application configuration
 * @returns {object} Application configuration
 */
export const getConfiguration = () => {
  const now = Date.now();
  
  // Check if cache is valid
  if (cachedConfig && cacheTimestamp && (now - cacheTimestamp) < (CACHE_TTL.CONFIG * 1000)) {
    logger.debug('Returning cached configuration');
    return cachedConfig;
  }

  // Generate fresh configuration
  logger.info('Generating fresh configuration');
  cachedConfig = getAppConfig();
  cacheTimestamp = now;

  return cachedConfig;
};

/**
 * Clear configuration cache
 * Useful for testing or when configuration needs to be refreshed
 */
export const clearConfigCache = () => {
  cachedConfig = null;
  cacheTimestamp = null;
  logger.info('Configuration cache cleared');
};

export default {
  getConfiguration,
  clearConfigCache
};
