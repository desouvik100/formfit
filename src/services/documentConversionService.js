import { conversions } from './conversionQueue.mjs';
/**
 * Document Conversion Service
 * Main orchestrator for async document conversion jobs
 */

import { logger } from '../config/logger.js';
import { config } from '../config/environment.js';
import ConversionJob from '../models/ConversionJob.js';
import * as inMemoryJobStore from './inMemoryJobStore.js';
import { convertDocxToPdf } from './docxToPdfConverter.js';
import { convertPdfToDocx } from './pdfToDocxConverter.js';
import { storeUploadedFile, createOutputFilePath, formatFileSize } from './fileStorageService.js';
import { deleteJobFiles } from '../utils/tempFileManager.js';
import { v4 as uuidv4 } from 'uuid';

// Determine if we're using MongoDB or in-memory storage
const useDatabase = config.database.isConfigured;

/**
 * Create a new conversion job
 */
export async function createConversionJob(file, conversionType, maxSizeBytes) {
  const jobId = uuidv4();
  let start;
  let reserved = false;
  
  try {
    const ready = new Promise(resolve => { start = resolve; });
    conversions.enqueue(async () => {
      const options = await ready;
      if (!options) return;
      let completed = false;
      try {
        completed = await processConversionJob(jobId, options);
      } finally {
        // The source is no longer needed once conversion ends, including failures.
        const cleanup = await deleteJobFiles(file.path, completed ? null : outputInfo.fullPath);
        if (!cleanup.outputDeleted) logger.warn('Partial output cleanup deferred');
        if (!cleanup.inputDeleted) logger.warn('Source cleanup deferred to scheduled cleanup');
      }
    }).catch(error => logger.error('Background conversion failed', error));
    reserved = true;
    // Determine expected file type and output extension
    const { expectedType, outputExtension } = getConversionConfig(conversionType);

    // Store and validate uploaded file
    const fileInfo = await storeUploadedFile(file, expectedType, maxSizeBytes);

    // Create output file path
    const outputInfo = createOutputFilePath(fileInfo.originalName, outputExtension);

    // Create job record (database or in-memory)
    const job = useDatabase 
      ? await ConversionJob.create({
          jobId,
          type: conversionType,
          status: 'pending',
          originalFileName: fileInfo.originalName,
          inputFilePath: fileInfo.filePath,
          outputFilePath: outputInfo.fullPath,
          outputFileName: outputInfo.filename,
          inputSizeBytes: fileInfo.sizeBytes,
          metadata: {
            mimeType: fileInfo.mimeType,
            format: fileInfo.extension
          }
        })
      : inMemoryJobStore.createJob({
          jobId,
          type: conversionType,
          status: 'pending',
          originalFileName: fileInfo.originalName,
          inputFilePath: fileInfo.filePath,
          outputFilePath: outputInfo.fullPath,
          outputFileName: outputInfo.filename,
          inputSizeBytes: fileInfo.sizeBytes,
          metadata: {
            mimeType: fileInfo.mimeType,
            format: fileInfo.extension
          }
        });

    logger.info('Conversion job created');

    // Store maxSizeBytes on metadata and start async conversion
    const isPremiumLimit = maxSizeBytes > 30 * 1024 * 1024;

    start({ maxSizeBytes, maxPages: isPremiumLimit ? 150 : 50 });

    return {
      jobId: job.jobId,
      status: job.status,
      type: job.type,
      originalFileName: job.originalFileName,
      inputSizeFormatted: formatFileSize(job.inputSizeBytes),
      createdAt: job.createdAt,
      estimatedTimeSeconds: estimateConversionTime(conversionType, job.inputSizeBytes)
    };

  } catch (error) {
    if (reserved) start(null);
    logger.error(`Failed to create conversion job:`, error);
    
    // Clean up uploaded file if job creation fails
    if (file && file.path) {
      await deleteJobFiles(file.path, null);
    }
    
    throw error;
  }
}

/**
 * Process conversion job asynchronously
 */
async function processConversionJob(jobId, options = {}) {
  const startTime = Date.now();
  
  try {
    // Get job
    const job = useDatabase 
      ? await ConversionJob.findOne({ jobId })
      : inMemoryJobStore.findJobByJobId(jobId);
    
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    // Update status to processing
    if (useDatabase) {
      job.status = 'processing';
      job.startedAt = new Date();
      await job.save();
    } else {
      inMemoryJobStore.updateJob(jobId, {
        status: 'processing',
        startedAt: new Date()
      });
    }

    logger.info('Processing conversion job');

    // Perform conversion based on type
    let result;
    
    if (job.type === 'docx-to-pdf') {
      result = await convertDocxToPdf(job.inputFilePath, job.outputFilePath);
    } else if (job.type === 'pdf-to-docx') {
      result = await convertPdfToDocx(job.inputFilePath, job.outputFilePath, options);
    } else {
      throw new Error(`Unknown conversion type: ${job.type}`);
    }

    // Update job with success
    const updates = {
      status: 'completed',
      outputSizeBytes: result.outputSizeBytes,
      conversionTimeMs: result.conversionTimeMs || (Date.now() - startTime),
      completedAt: new Date()
    };
    
    if (result.pageCount) {
      if (!job.metadata) job.metadata = {};
      job.metadata.pageCount = result.pageCount;
      updates.metadata = job.metadata;
    }
    
    if (useDatabase) {
      Object.assign(job, updates);
      await job.save();
    } else {
      inMemoryJobStore.updateJob(jobId, updates);
    }

    logger.info('Conversion completed');
    return true;

  } catch (error) {
    logger.error('Conversion failed for job');

    // Update job with failure
    try {
      const job = useDatabase 
        ? await ConversionJob.findOne({ jobId })
        : inMemoryJobStore.findJobByJobId(jobId);
        
      if (job) {
        const updates = {
          status: 'failed',
          // Keep internal paths and converter diagnostics out of public job responses.
          errorMessage: error.message === 'Conversion needs LibreOffice to preserve these characters. Please retry later.'
            ? 'The server cannot preserve all characters right now. Try again later.'
            : error.message === 'OCR busy' ? 'Scan reader is busy. Try again shortly.'
            : error.message === 'OCR unavailable' ? 'Could not process the scan. Try another PDF or retry later.'
            : /scanned|image-based/i.test(error.message) ? 'This PDF appears blank. Check the original file and try again.'
            : /password|encrypted/i.test(error.message) ? 'Unlock the document before converting.'
            : /too large|too many|too much|smaller/i.test(error.message) ? 'Document too large. Try a smaller file.'
            : /timed out/i.test(error.message) ? 'Conversion timed out. Try a smaller file.'
            : 'Conversion failed. Check the document format and try again.',
          errorCode: error.code || 'CONVERSION_ERROR',
          completedAt: new Date()
        };
        
        if (useDatabase) {
          Object.assign(job, updates);
          await job.save();
        } else {
          inMemoryJobStore.updateJob(jobId, updates);
        }
      }
    } catch (updateError) {
      logger.error(`Failed to update job status:`, updateError);
    }
  }
}

/**
 * Get job status
 */
export async function getJobStatus(jobId) {
  const job = useDatabase 
    ? await ConversionJob.findOne({ jobId }).lean()
    : inMemoryJobStore.findJobByJobId(jobId);
  
  if (!job) {
    return null;
  }

  // Calculate expiration time (1 hour from creation)
  const expiresAt = new Date(job.createdAt.getTime() + 3600000);

  if (Date.now() >= expiresAt.getTime()) return null;

  const response = {
    jobId: job.jobId,
    type: job.type,
    status: job.status,
    originalFileName: job.originalFileName,
    inputSizeBytes: job.inputSizeBytes,
    inputSizeFormatted: formatFileSize(job.inputSizeBytes),
    createdAt: job.createdAt,
    expiresAt
  };

  // Add output info if completed
  if (job.status === 'completed') {
    response.outputFileName = job.outputFileName;
    response.outputSizeBytes = job.outputSizeBytes;
    response.outputSizeFormatted = formatFileSize(job.outputSizeBytes);
    response.conversionTimeMs = job.conversionTimeMs;
    response.completedAt = job.completedAt;
    response.downloadUrl = `/api/v1/documents/download/${job.jobId}`;
    
    if (job.metadata?.pageCount) {
      response.pageCount = job.metadata.pageCount;
    }
  }

  // Add error info if failed
  if (job.status === 'failed') {
    response.errorMessage = job.errorMessage;
    response.errorCode = job.errorCode;
    response.completedAt = job.completedAt;
  }

  return response;
}

/**
 * Get conversion file paths for download
 */
export async function getConversionFile(jobId) {
  const job = useDatabase 
    ? await ConversionJob.findOne({ jobId })
    : inMemoryJobStore.findJobByJobId(jobId);
  
  if (!job) {
    return null;
  }

  if (job.status !== 'completed') {
    return {
      status: job.status,
      message: job.status === 'failed' 
        ? 'Conversion failed.'
        : 'Conversion is still in progress. Please wait.'
    };
  }

  // Check if file has expired (1 hour)
  const age = Date.now() - job.createdAt.getTime();
  const maxAge = 3600000; // 1 hour
  
  if (age >= maxAge) {
    return {
      status: 'expired',
      message: 'Download link has expired. Converted files are available for 1 hour.'
    };
  }

  return {
    status: 'completed',
    filePath: job.outputFilePath,
    fileName: job.outputFileName,
    sizeBytes: job.outputSizeBytes,
    mimeType: getMimeType(job.type)
  };
}

/**
 * Get conversion configuration
 */
function getConversionConfig(conversionType) {
  const configs = {
    'pdf-to-docx': {
      expectedType: 'pdf',
      outputExtension: '.docx'
    },
    'docx-to-pdf': {
      expectedType: 'docx',
      outputExtension: '.pdf'
    }
  };

  const config = configs[conversionType];
  
  if (!config) {
    throw new Error(`Invalid conversion type: ${conversionType}`);
  }

  return config;
}

/**
 * Get MIME type for conversion output
 */
function getMimeType(conversionType) {
  const mimeTypes = {
    'pdf-to-docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'docx-to-pdf': 'application/pdf'
  };

  return mimeTypes[conversionType] || 'application/octet-stream';
}

/**
 * Estimate conversion time
 */
function estimateConversionTime(conversionType, fileSizeBytes) {
  const sizeMB = fileSizeBytes / (1024 * 1024);
  
  // DOCX to PDF: ~2-3 seconds per MB + 5s overhead
  if (conversionType === 'docx-to-pdf') {
    return Math.min(Math.ceil(sizeMB * 2.5) + 5, 30);
  }
  
  // PDF to DOCX: ~3-5 seconds per MB + 5s overhead
  if (conversionType === 'pdf-to-docx') {
    return Math.min(Math.ceil(sizeMB * 4) + 5, 30);
  }
  
  return 15; // Default estimate
}

/**
 * Delete conversion job and associated files
 */
export async function deleteConversionJob(jobId) {
  const job = useDatabase 
    ? await ConversionJob.findOne({ jobId })
    : inMemoryJobStore.findJobByJobId(jobId);
  
  if (!job) {
    return false;
  }

  // Delete files
  await deleteJobFiles(job.inputFilePath, job.outputFilePath);

  // Delete job record
  if (useDatabase) {
    await ConversionJob.deleteOne({ jobId });
  } else {
    inMemoryJobStore.deleteJob(jobId);
  }

  logger.info('Deleted conversion job');

  return true;
}

/**
 * Get job statistics
 */
export async function getJobStatistics() {
  if (useDatabase) {
    const [totalJobs, pendingJobs, processingJobs, completedJobs, failedJobs] = await Promise.all([
      ConversionJob.countDocuments(),
      ConversionJob.countDocuments({ status: 'pending' }),
      ConversionJob.countDocuments({ status: 'processing' }),
      ConversionJob.countDocuments({ status: 'completed' }),
      ConversionJob.countDocuments({ status: 'failed' })
    ]);

    return {
      total: totalJobs,
      pending: pendingJobs,
      processing: processingJobs,
      completed: completedJobs,
      failed: failedJobs
    };
  } else {
    const stats = inMemoryJobStore.getStats();
    return {
      total: stats.totalJobs,
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      storage: 'in-memory'
    };
  }
}

export default {
  createConversionJob,
  getJobStatus,
  getConversionFile,
  deleteConversionJob,
  getJobStatistics
};
