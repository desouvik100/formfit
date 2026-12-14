import { conversions } from '../services/conversionQueue.mjs';
function available(req,res,next) {
  if (conversions.full) return res.status(503).json({success:false,message:'Converter busy. Please retry shortly.'});
  next();
}
import { metricsAccess } from '../middleware/metricsAccess.js';
/**
 * Document Conversion Routes
 */

import express from 'express';
import { uploadDocument } from '../middleware/fileUpload.js';
import { resolvePremiumEntitlement } from '../middleware/premiumAuth.js';
import {
  conversionRateLimiter,
  jobStatusRateLimiter,
  downloadRateLimiter
} from '../middleware/documentRateLimiter.js';
import {
  convertPdfToDocx,
  convertDocxToPdf,
  getJob,
  downloadConvertedFile,
  getStats,
  getLimitations
} from '../controllers/documentController.js';

const router = express.Router();

/**
 * POST /documents/pdf-to-docx
 * Convert PDF to DOCX (premium token checked before rate limiting & upload size limit)
 */
router.post(
  '/documents/pdf-to-docx',
  resolvePremiumEntitlement,
  available,
  conversionRateLimiter,
  uploadDocument,
  convertPdfToDocx
);

/**
 * POST /documents/docx-to-pdf
 * Convert DOCX to PDF (premium token checked before rate limiting & upload size limit)
 */
router.post(
  '/documents/docx-to-pdf',
  resolvePremiumEntitlement,
  available,
  conversionRateLimiter,
  uploadDocument,
  convertDocxToPdf
);

/**
 * GET /documents/jobs/:jobId
 * Get conversion job status
 */
router.get(
  '/documents/jobs/:jobId',
  jobStatusRateLimiter,
  getJob
);

/**
 * GET /documents/download/:jobId
 * Download converted document
 */
router.get(
  '/documents/download/:jobId',
  downloadRateLimiter,
  downloadConvertedFile
);

/**
 * GET /documents/limitations
 * Get conversion limitations
 */
router.get(
  '/documents/limitations',
  getLimitations
);

/**
 * GET /documents/stats
 * Get conversion statistics
 */
router.get(
  '/documents/stats',
  metricsAccess,
  getStats
);

export default router;
