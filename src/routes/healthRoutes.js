/**
 * Health check routes
 */

import express from 'express';
import { getHealth } from '../controllers/healthController.js';

const router = express.Router();

/**
 * GET /api/v1/health
 * Health check endpoint
 */
router.get('/health', getHealth);

export default router;
