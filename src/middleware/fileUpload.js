/**
 * File Upload Middleware
 * Configures multer for document upload
 */

import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { TEMP_UPLOADS_DIR } from '../utils/tempFileManager.js';
import { ValidationError } from '../utils/errorTypes.js';
import { logger } from '../config/logger.js';

// File size limits (in bytes)
export const MAX_FILE_SIZE_FREE = 25 * 1024 * 1024;    // 25 MB
export const MAX_FILE_SIZE_PREMIUM = 100 * 1024 * 1024; // 100 MB

/**
 * Multer storage configuration
 */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, TEMP_UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    // Generate UUID-based filename
    const uuid = uuidv4();
    const ext = path.extname(file.originalname);
    const filename = `${uuid}${ext}`;
    
    // Store UUID in request for tracking
    req.fileUuid = uuid;
    
    cb(null, filename);
  }
});

/**
 * File filter for allowed types
 */
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword', // Legacy .doc
    'application/zip', // DOCX is a ZIP
    'application/octet-stream', // Generic Android/OkHttp upload stream; magic bytes validated downstream
  ];

  const allowedExtensions = ['.pdf', '.docx', '.doc'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (!allowedExtensions.includes(ext)) {
    logger.warn(`Rejected file with invalid extension: ${ext}`);
    return cb(
      new ValidationError(
        `Invalid file type. Only PDF and DOCX files are supported.`,
        'INVALID_FILE_TYPE'
      ),
      false
    );
  }

  if (!allowedMimeTypes.includes(file.mimetype)) {
    logger.warn(`Rejected file with invalid MIME type: ${file.mimetype}`);
    return cb(
      new ValidationError(
        `Invalid MIME type. Expected PDF or DOCX.`,
        'INVALID_MIME_TYPE'
      ),
      false
    );
  }

  cb(null, true);
};

/**
 * Create multer upload instance with limits
 */
function createUploadMiddleware(maxSize) {
  return multer({
    storage,
    fileFilter,
    limits: {
      fileSize: maxSize,
      files: 1 // Only one file per request
    }
  });
}

/**
 * Upload middleware for free tier
 */
export const uploadFree = createUploadMiddleware(MAX_FILE_SIZE_FREE);

/**
 * Upload middleware for premium tier
 */
export const uploadPremium = createUploadMiddleware(MAX_FILE_SIZE_PREMIUM);

/**
 * Dynamic upload middleware based on premium status
 */
export function uploadDocument(req, res, next) {
  // TODO: Check premium status from JWT or database
  const isPremium = req.user?.isPremium || false;
  
  const upload = isPremium ? uploadPremium : uploadFree;
  const uploadSingle = upload.single('file');

  uploadSingle(req, res, (err) => {
    if (err) {
      // Multer errors
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          const maxSizeMB = isPremium ? 100 : 25;
          return res.status(413).json({
            success: false,
            message: `File size exceeds maximum limit for ${isPremium ? 'premium' : 'free'} tier (${maxSizeMB} MB).`,
            code: 'FILE_TOO_LARGE',
            details: {
              maxSizeBytes: isPremium ? MAX_FILE_SIZE_PREMIUM : MAX_FILE_SIZE_FREE,
              isPremium
            }
          });
        }

        if (err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({
            success: false,
            message: 'Only one file can be uploaded at a time.',
            code: 'TOO_MANY_FILES'
          });
        }

        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
          return res.status(400).json({
            success: false,
            message: 'Unexpected field name. Use "file" as the field name.',
            code: 'INVALID_FIELD_NAME'
          });
        }

        logger.error('Multer error:', err);
        return res.status(400).json({
          success: false,
          message: 'File upload failed.',
          code: 'UPLOAD_ERROR'
        });
      }

      // Custom validation errors
      if (err instanceof ValidationError) {
        return res.status(400).json({
          success: false,
          message: err.message,
          code: err.code || 'VALIDATION_ERROR'
        });
      }

      // Unknown errors
      logger.error('Unknown upload error:', err);
      return res.status(500).json({
        success: false,
        message: 'An error occurred during file upload.',
        code: 'INTERNAL_ERROR'
      });
    }

    // Check if file was uploaded
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please provide a file in the "file" field.',
        code: 'NO_FILE_PROVIDED'
      });
    }

    // Log successful upload
    logger.info(`File uploaded: ${req.file.originalname} (${req.file.size} bytes)`);

    next();
  });
}

export default {
  uploadDocument,
  uploadFree,
  uploadPremium,
  MAX_FILE_SIZE_FREE,
  MAX_FILE_SIZE_PREMIUM
};
