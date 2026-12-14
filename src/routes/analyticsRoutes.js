import { metricsAccess } from '../middleware/metricsAccess.js';
/**
 * Analytics & Error Tracking Routes
 */

import express from 'express';
import { trackEvent, fetchAnalyticsSummary } from '../controllers/analyticsController.js';

const router = express.Router();

router.post('/analytics/event', trackEvent);
router.get('/analytics/summary', metricsAccess, fetchAnalyticsSummary);

export default router;
