/**
 * Express application setup
 */

import express from 'express';
import { httpLogger } from './config/logger.js';
import { config } from './config/environment.js';
import {
  securityHeaders,
  corsMiddleware,
  apiRateLimiter
} from './middleware/security.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import routes from './routes/index.js';
import legalRoutes from './routes/legalRoutes.js';

// Create Express app
const app = express();

// Trust proxy (needed for rate limiting behind reverse proxies)
app.set('trust proxy', 1);

// Security middleware
app.use(securityHeaders);
app.use(corsMiddleware);

// Request logging
app.use(httpLogger);

// Body parsing
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// General rate limiting
app.use(apiRateLimiter);

// Legal HTML pages (Privacy Policy & Terms for Google Play)
app.use('/', legalRoutes);

// Mount API routes
app.use(`/api/${config.apiVersion}`, routes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: `Welcome to ${config.app.name}`,
    version: config.app.latestVersion,
    documentation: `/api/${config.apiVersion}/health`
  });
});

// 404 handler - must be after all routes
app.use(notFoundHandler);

// Error handler - must be last
app.use(errorHandler);

export default app;
