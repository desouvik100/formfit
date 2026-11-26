/**
 * Analytics & Error Telemetry Controller
 */

import { z } from 'zod';
import { recordAnalyticsEvent, getAnalyticsSummary } from '../services/analyticsService.js';
import { formatSuccess, formatError } from '../utils/responseFormatter.js';
import { HTTP_STATUS, ERROR_CODES } from '../utils/constants.js';

const analyticsSchema = z.object({
  category: z.enum(['conversion', 'ad', 'error', 'lifecycle']),
  action: z.string().trim().min(1).max(80),
  tool: z.string().trim().max(60).optional(),
  label: z.string().trim().max(160).optional(),
  platform: z.enum(['android', 'ios', 'web', 'backend', 'unknown']).optional(),
  appVersion: z.string().trim().max(32).optional(),
  isPremium: z.boolean().optional(),
  metadata: z.record(z.any()).optional()
});

export const trackEvent = async (req, res, next) => {
  try {
    const parsed = analyticsSchema.safeParse(req.body);
    if (!parsed.success) {
      return formatError(
        res,
        HTTP_STATUS.BAD_REQUEST,
        'Invalid analytics payload',
        ERROR_CODES.VALIDATION_ERROR,
        parsed.error.flatten().fieldErrors
      );
    }

    const result = await recordAnalyticsEvent(parsed.data);
    return formatSuccess(res, HTTP_STATUS.CREATED, 'Analytics event recorded', result);
  } catch (error) {
    next(error);
  }
};

export const fetchAnalyticsSummary = async (req, res, next) => {
  try {
    const summary = await getAnalyticsSummary();
    return formatSuccess(res, HTTP_STATUS.OK, 'Analytics summary retrieved', summary);
  } catch (error) {
    next(error);
  }
};

export default {
  trackEvent,
  fetchAnalyticsSummary
};
