import dns from 'node:dns';
import mongoose from 'mongoose';
import { logger } from './logger.js';
import { config } from './environment.js';

export const dbState = {
  isConnected: false,
  isConnecting: false,
  error: null
};

export const connectDatabase = async () => {
  if (!config.database.isConfigured) {
    logger.warn('MongoDB URI not configured. Running without database connection.');
    dbState.error = 'Not configured';
    return false;
  }

  if (dbState.isConnected) {
    logger.info('Database already connected');
    return true;
  }

  if (dbState.isConnecting) {
    logger.info('Database connection already in progress');
    return false;
  }

  try {
    dbState.isConnecting = true;

    const options = {
      maxPoolSize: 10,
      minPoolSize: 2,
      socketTimeoutMS: 45000,
      serverSelectionTimeoutMS: 5000,
      family: 4 // Use IPv4
    };

    try {
      await mongoose.connect(config.database.uri, options);
    } catch (firstError) {
      // On Windows/ISP networks where local DNS rejects SRV lookups, retry using public resolvers
      const msg = firstError?.message || '';
      if (config.database.uri.startsWith('mongodb+srv://') && (msg.includes('querySrv') || msg.includes('ECONNREFUSED'))) {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        await mongoose.connect(config.database.uri, options);
      } else {
        throw firstError;
      }
    }

    dbState.isConnected = true;
    dbState.isConnecting = false;
    dbState.error = null;

    logger.info('✅ MongoDB connected successfully');
    return true;
  } catch (error) {
    dbState.isConnected = false;
    dbState.isConnecting = false;
    dbState.error = error.message;

    logger.error({ err: error }, '❌ MongoDB connection failed');
    return false;
  }
};

/**
 * Disconnect from MongoDB
 */
export const disconnectDatabase = async () => {
  if (!dbState.isConnected) {
    return;
  }

  try {
    await mongoose.disconnect();
    dbState.isConnected = false;
    dbState.error = null;
    logger.info('MongoDB disconnected');
  } catch (error) {
    logger.error({ err: error }, 'Error disconnecting from MongoDB');
  }
};

/**
 * Get database connection status
 */
export const getDatabaseStatus = () => {
  if (dbState.isConnected || mongoose.connection.readyState === 1) {
    return 'connected';
  }

  if (!config.database.isConfigured) {
    return 'not_configured';
  }

  if (dbState.isConnecting) {
    return 'connecting';
  }

  if (dbState.error) {
    return 'error';
  }

  return 'disconnected';
};

/**
 * Check if database is healthy
 */
export const isDatabaseHealthy = () => {
  return dbState.isConnected || mongoose.connection.readyState === 1;
};

// Handle connection events (syncs state even when mongoose.connect() is called directly in tests)
mongoose.connection.on('connected', () => {
  dbState.isConnected = true;
  dbState.isConnecting = false;
  dbState.error = null;
  logger.info('Mongoose connected to MongoDB');
});

mongoose.connection.on('error', (err) => {
  logger.error({ err }, 'Mongoose connection error');
  dbState.error = err.message;
});

mongoose.connection.on('disconnected', () => {
  logger.warn('Mongoose disconnected from MongoDB');
  dbState.isConnected = false;
});

// Graceful shutdown
process.on('SIGINT', async () => {
  await disconnectDatabase();
  process.exit(0);
});

export default {
  connect: connectDatabase,
  disconnect: disconnectDatabase,
  getStatus: getDatabaseStatus,
  isHealthy: isDatabaseHealthy,
  state: dbState
};

