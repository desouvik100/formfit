/**
 * In-Memory Job Store
 * Fallback storage when MongoDB is not configured
 */

import { logger } from '../config/logger.js';

// In-memory job storage
const jobs = new Map();

/**
 * Create a new job
 */
export function createJob(jobData) {
  const job = {
    ...jobData,
    createdAt: new Date(),
    _id: jobData.jobId // Mock MongoDB _id
  };
  
  jobs.set(jobData.jobId, job);
  logger.info(`In-memory job created: ${jobData.jobId}`);
  
  return job;
}

/**
 * Find job by jobId
 */
export function findJobByJobId(jobId) {
  return jobs.get(jobId) || null;
}

/**
 * Update job
 */
export function updateJob(jobId, updates) {
  const job = jobs.get(jobId);
  if (!job) {
    throw new Error(`Job not found: ${jobId}`);
  }
  
  Object.assign(job, updates);
  jobs.set(jobId, job);
  
  return job;
}

/**
 * Delete job
 */
export function deleteJob(jobId) {
  return jobs.delete(jobId);
}

/**
 * Find old jobs for cleanup
 */
export function findOldJobs(cutoffDate) {
  const oldJobs = [];
  
  for (const [jobId, job] of jobs.entries()) {
    if (job.createdAt < cutoffDate) {
      oldJobs.push(job);
    }
  }
  
  return oldJobs;
}

/**
 * Delete multiple jobs
 */
export function deleteJobs(jobIds) {
  let deletedCount = 0;
  
  for (const jobId of jobIds) {
    if (jobs.delete(jobId)) {
      deletedCount++;
    }
  }
  
  return { deletedCount };
}

/**
 * Get store stats
 */
export function getStats() {
  return {
    totalJobs: jobs.size,
    isInMemory: true
  };
}

// Auto-cleanup old jobs every hour (unref so Node/Jest exits cleanly)
const cleanupTimer = setInterval(() => {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const oldJobs = findOldJobs(oneHourAgo);

  if (oldJobs.length > 0) {
    const jobIds = oldJobs.map(j => j.jobId);
    const result = deleteJobs(jobIds);
    logger.info(`In-memory cleanup: ${result.deletedCount} old jobs deleted`);
  }
}, 60 * 60 * 1000);

if (cleanupTimer.unref) {
  cleanupTimer.unref();
}
