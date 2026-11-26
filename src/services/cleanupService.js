/**
 * Cleanup Service
 * Scheduled cleanup of expired temporary files and conversion jobs
 */

import { logger } from '../config/logger.js';
import { config } from '../config/environment.js';
import { cleanupExpiredFiles, getTempDirectoryStats } from '../utils/tempFileManager.js';
import ConversionJob from '../models/ConversionJob.js';
import * as inMemoryJobStore from './inMemoryJobStore.js';
import { deleteJobFiles } from '../utils/tempFileManager.js';

// Cleanup intervals
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const FILE_MAX_AGE_MS = 60 * 60 * 1000;     // 1 hour

let cleanupIntervalId = null;
const useDatabase = config.database.isConfigured;

/**
 * Clean up expired temporary files
 */
async function cleanupFiles() {
  try {
    logger.info('Starting file cleanup...');
    const result = await cleanupExpiredFiles(FILE_MAX_AGE_MS);
    
    logger.info(`File cleanup completed: ${result.totalDeleted} files deleted`);
    
    return result;
  } catch (error) {
    logger.error('File cleanup failed:', error);
    return null;
  }
}

/**
 * Clean up failed or completed conversion jobs
 */
async function cleanupJobs() {
  if (!useDatabase) {
    // In-memory store handles its own cleanup
    logger.info('Job cleanup skipped (using in-memory storage)');
    return { deletedCount: 0 };
  }
  
  try {
    // Find jobs older than 1 hour that are completed or failed
    const oneHourAgo = new Date(Date.now() - FILE_MAX_AGE_MS);
    
    const expiredJobs = await ConversionJob.find({
      createdAt: { $lt: oneHourAgo },
      status: { $in: ['completed', 'failed'] }
    }).lean();

    let deletedCount = 0;

    for (const job of expiredJobs) {
      try {
        // Delete associated files
        await deleteJobFiles(job.inputFilePath, job.outputFilePath);
        
        // Delete job record (MongoDB TTL will also handle this)
        await ConversionJob.deleteOne({ _id: job._id });
        
        deletedCount++;
        logger.debug(`Cleaned up expired job: ${job.jobId}`);
      } catch (error) {
        logger.warn(`Failed to cleanup job ${job.jobId}:`, error.message);
      }
    }

    logger.info(`Job cleanup completed: ${deletedCount} jobs deleted`);
    
    return { deletedCount };
  } catch (error) {
    logger.error('Job cleanup failed:', error);
    return { deletedCount: 0 };
  }
}

/**
 * Get cleanup statistics
 */
export async function getCleanupStats() {
  try {
    const tempStats = await getTempDirectoryStats();
    
    const jobCount = useDatabase 
      ? await ConversionJob.countDocuments()
      : inMemoryJobStore.getStats().totalJobs;

    return {
      temporaryFiles: tempStats,
      activeJobs: jobCount,
      lastCleanup: new Date().toISOString(),
      storage: useDatabase ? 'mongodb' : 'in-memory'
    };
  } catch (error) {
    logger.error('Failed to get cleanup stats:', error);
    return null;
  }
}

/**
 * Run full cleanup (files + jobs)
 */
export async function runCleanup() {
  logger.info('Starting scheduled cleanup...');
  
  const startTime = Date.now();
  
  const [fileResult, jobResult] = await Promise.all([
    cleanupFiles(),
    cleanupJobs()
  ]);

  const duration = Date.now() - startTime;

  const summary = {
    duration,
    files: fileResult,
    jobs: jobResult,
    timestamp: new Date().toISOString()
  };

  logger.info(`Cleanup cycle completed in ${duration}ms`);
  
  return summary;
}

/**
 * Start scheduled cleanup
 */
export function startCleanupSchedule() {
  if (cleanupIntervalId) {
    logger.warn('Cleanup schedule already running');
    return;
  }

  logger.info(`Starting cleanup schedule (every ${CLEANUP_INTERVAL_MS / 1000}s)`);

  // Run immediately on start
  runCleanup().catch(error => {
    logger.error('Initial cleanup failed:', error);
  });

  // Schedule periodic cleanup
  cleanupIntervalId = setInterval(() => {
    runCleanup().catch(error => {
      logger.error('Scheduled cleanup failed:', error);
    });
  }, CLEANUP_INTERVAL_MS);

  return cleanupIntervalId;
}

/**
 * Stop scheduled cleanup
 */
export function stopCleanupSchedule() {
  if (cleanupIntervalId) {
    clearInterval(cleanupIntervalId);
    cleanupIntervalId = null;
    logger.info('Cleanup schedule stopped');
  }
}

/**
 * Manual cleanup trigger (for testing or admin endpoints)
 */
export async function triggerManualCleanup() {
  logger.info('Manual cleanup triggered');
  return await runCleanup();
}

export default {
  startCleanupSchedule,
  stopCleanupSchedule,
  runCleanup,
  triggerManualCleanup,
  getCleanupStats
};
