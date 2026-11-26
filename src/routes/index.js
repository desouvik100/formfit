/**
 * Route aggregator
 * Mounts all API routes
 */

import express from 'express';
import healthRoutes from './healthRoutes.js';
import configRoutes from './configRoutes.js';
import feedbackRoutes from './feedbackRoutes.js';
import premiumRoutes from './premiumRoutes.js';
import documentRoutes from './documentRoutes.js';
import analyticsRoutes from './analyticsRoutes.js';

const router = express.Router();

// Mount route modules
router.use('/', healthRoutes);
router.use('/', configRoutes);
router.use('/', feedbackRoutes);
router.use('/', premiumRoutes);
router.use('/', documentRoutes);
router.use('/', analyticsRoutes);

export default router;
