import { metricsAccess } from '../middleware/metricsAccess.js';
/**
 * Analytics & Error Tracking Routes
 */

import express from 'express';
import rateLimit from 'express-rate-limit';
import { trackEvent, fetchAnalyticsSummary } from '../controllers/analyticsController.js';

const router = express.Router();

const eventLimit = rateLimit({
  windowMs: 60000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});
router.post('/analytics/event', eventLimit, trackEvent);
router.get('/analytics/summary', metricsAccess, fetchAnalyticsSummary);

export default router;
