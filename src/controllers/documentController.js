/**
 * Document Conversion Controller
 * Handles document conversion requests
 */

import { logger } from '../config/logger.js';
import { formatSuccess, formatError } from '../utils/responseFormatter.js';
import {
  createConversionJob,
  getJobStatus,
  getConversionFile,
  getJobStatistics
} from '../services/documentConversionService.js';
import { getConversionLimitations } from '../services/pdfToDocxConverter.js';
import { MAX_FILE_SIZE_FREE, MAX_FILE_SIZE_PREMIUM } from '../middleware/fileUpload.js';
import fs from 'fs';
import { pipeline } from 'node:stream/promises';

/**
 * POST /documents/pdf-to-docx
 * Upload PDF and start conversion to DOCX
 */
export async function convertPdfToDocx(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (!req.file) {
      return formatError(res, 400, 'No file uploaded', 'NO_FILE_PROVIDED');
    }

    const isPremium = req.user?.isPremium || false;
    const maxSize = isPremium ? MAX_FILE_SIZE_PREMIUM : MAX_FILE_SIZE_FREE;

    const job = await createConversionJob(req.file, 'pdf-to-docx', maxSize);

    return formatSuccess(res, 201, 'PDF conversion started', {
      ...job,
      statusUrl: `/api/v1/documents/jobs/${job.jobId}`,
      limitations: getConversionLimitations().limitations
    });

  } catch (error) {
    logger.error('PDF to DOCX conversion request failed:', error);
    if (error.code === 'QUEUE_FULL') return formatError(res, 503, error.message, error.code);
    return formatError(res, 500, error.message, error.code || 'CONVERSION_ERROR');
  }
}

/**
 * POST /documents/docx-to-pdf
 * Upload DOCX and start conversion to PDF
 */
export async function convertDocxToPdf(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (!req.file) {
      return formatError(res, 400, 'No file uploaded', 'NO_FILE_PROVIDED');
    }

    const isPremium = req.user?.isPremium || false;
    const maxSize = isPremium ? MAX_FILE_SIZE_PREMIUM : MAX_FILE_SIZE_FREE;

    const job = await createConversionJob(req.file, 'docx-to-pdf', maxSize);

    return formatSuccess(res, 201, 'DOCX conversion started', {
      ...job,
      statusUrl: `/api/v1/documents/jobs/${job.jobId}`
    });

  } catch (error) {
    logger.error('DOCX to PDF conversion request failed:', error);
    if (error.code === 'QUEUE_FULL') return formatError(res, 503, error.message, error.code);
    return formatError(res, 500, error.message, error.code || 'CONVERSION_ERROR');
  }
}

/**
 * GET /documents/jobs/:jobId
 * Get conversion job status
 */
export async function getJob(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const { jobId } = req.params;

    const job = await getJobStatus(jobId);

    if (!job) {
      return formatError(res, 404, 'Conversion job not found', 'JOB_NOT_FOUND');
    }

    const message = job.status === 'completed' 
      ? 'Conversion completed successfully'
      : job.status === 'failed'
      ? 'Conversion failed'
      : job.status === 'processing'
      ? 'Conversion in progress'
      : 'Conversion pending';

    return formatSuccess(res, 200, message, job);

  } catch (error) {
    logger.error('Get job status failed:', error);
    return formatError(res, 500, 'Failed to retrieve job status', 'INTERNAL_ERROR');
  }
}

/**
 * GET /documents/download/:jobId
 * Download converted document
 */
export async function downloadConvertedFile(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const { jobId } = req.params;

    const fileInfo = await getConversionFile(jobId);

    if (!fileInfo) {
      return formatError(res, 404, 'Conversion job not found', 'JOB_NOT_FOUND');
    }

    if (fileInfo.status !== 'completed') {
      const statusCode = fileInfo.status === 'expired' ? 410 : 400;
      return formatError(res, statusCode, fileInfo.message, fileInfo.status.toUpperCase());
    }

    // Validate the same file descriptor we stream, even if cleanup races the request.
    const file = await fs.promises.open(fileInfo.filePath, 'r');
    try {
      const stat = await file.stat();
      if (!stat.isFile() || !stat.size || stat.size !== fileInfo.sizeBytes) {
        return formatError(res, 500, 'Converted file is incomplete. Please convert again.', 'INCOMPLETE_OUTPUT');
      }
      if (res.destroyed) return;
      res.setHeader('Content-Type', fileInfo.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${fileInfo.fileName}"`);
      res.setHeader('Content-Length', stat.size);

      const stream = file.createReadStream({ autoClose: false, end: stat.size - 1 });
      await pipeline(stream, res);
      logger.info('File downloaded');
    } finally {
      await file.close();
    }
  } catch (error) {
    if (error.code === 'ENOENT' && !res.headersSent) {
      return formatError(res, 404, 'Converted file not found or has been deleted', 'FILE_NOT_FOUND');
    }
    if (res.destroyed) return;
    logger.error('Download failed');
    if (!res.headersSent) {
      return formatError(res, 500, 'Failed to download file', 'INTERNAL_ERROR');
    }
  }
}

/**
 * GET /documents/stats
 * Get conversion statistics (admin only)
 */
export async function getStats(req, res) {
  try {
    const stats = await getJobStatistics();
    return formatSuccess(res, 200, 'Statistics retrieved', stats);
  } catch (error) {
    logger.error('Get stats failed:', error);
    return formatError(res, 500, 'Failed to retrieve statistics', 'INTERNAL_ERROR');
  }
}

/**
 * GET /documents/limitations
 * Get conversion limitations and requirements
 */
export function getLimitations(req, res) {
  const limitations = getConversionLimitations();
  return formatSuccess(res, 200, 'Conversion limitations', limitations);
}

export default {
  convertPdfToDocx,
  convertDocxToPdf,
  getJob,
  downloadConvertedFile,
  getStats,
  getLimitations
};
