/**
 * Server entry point
 */

import app from './app.js';
import { config } from './config/environment.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { initializeTempDirectories } from './utils/tempFileManager.js';
import { startCleanupSchedule, stopCleanupSchedule } from './services/cleanupService.js';

let server;

/**
 * Start the server
 */
const startServer = async () => {
  try {
    // Initialize temporary directories for document conversion
    await initializeTempDirectories();

    // Attempt to connect to database
    await connectDatabase();

    // Start cleanup schedule for temporary files
    startCleanupSchedule();

    // Start HTTP server
    server = app.listen(config.port, () => {
      logger.info(`
╔════════════════════════════════════════════════════════════╗
║                                                            ║
║  🚀 ${config.app.name} Server Started                     ║
║                                                            ║
║  Environment: ${config.env.padEnd(15)}                             ║
║  Port:        ${config.port.toString().padEnd(15)}                             ║
║  API Version: ${config.apiVersion.padEnd(15)}                             ║
║  Database:    ${(config.database.isConfigured ? 'Configured' : 'Not Configured').padEnd(15)}                             ║
║                                                            ║
║  Health:      http://localhost:${config.port}/api/${config.apiVersion}/health      ║
║  Root:        http://localhost:${config.port}/                       ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝
      `);
    });

    // Handle server errors
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`Port ${config.port} is already in use`);
      } else {
        logger.error({ err: error }, 'Server error');
      }
      process.exit(1);
    });

  } catch (error) {
    logger.error({ err: error }, 'Failed to start server');
    process.exit(1);
  }
};

/**
 * Graceful shutdown
 */
const gracefulShutdown = async (signal) => {
  logger.info(`${signal} signal received: closing HTTP server`);

  if (server) {
    server.close(async () => {
      logger.info('HTTP server closed');
      
      // Stop cleanup schedule
      stopCleanupSchedule();
      
      // Close database connection
      await disconnectDatabase();
      
      logger.info('Graceful shutdown complete');
      process.exit(0);
    });

    // Force close after 10 seconds
    setTimeout(() => {
      logger.error('Could not close connections in time, forcefully shutting down');
      process.exit(1);
    }, 10000);
  } else {
    await disconnectDatabase();
    process.exit(0);
  }
};

// Handle shutdown signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error({ err: error }, 'Uncaught Exception');
  gracefulShutdown('uncaughtException');
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error({ reason, promise }, 'Unhandled Rejection');
  gracefulShutdown('unhandledRejection');
});

// Start the server
startServer();
