/**
 * File Storage Service
 * Manages temporary file storage and retrieval
 */

import fs from 'fs/promises';
import path from 'path';
import { logger } from '../config/logger.js';
import { 
  generateUploadPath, 
  generateOutputPath,
  deleteFile,
  TEMP_UPLOADS_DIR,
  TEMP_OUTPUTS_DIR
} from '../utils/tempFileManager.js';
import {
  validateFileSignature,
  validateFileSize,
  validateFileExists
} from '../utils/fileValidator.js';
import { ValidationError } from '../utils/errorTypes.js';

/**
 * Store uploaded file with validation
 */
export async function storeUploadedFile(file, expectedType, maxSizeBytes) {
  try {
    // Validate file exists
    await validateFileExists(file.path);

    // Validate file size
    validateFileSize(file.size, maxSizeBytes);

    // Validate file signature (magic bytes)
    await validateFileSignature(file.path, expectedType);

    // Get file stats
    const stats = await fs.stat(file.path);

    logger.info(`File validated and stored: ${file.originalname} (${stats.size} bytes)`);

    return {
      filePath: file.path,
      fileName: file.filename,
      originalName: file.originalname,
      sizeBytes: stats.size,
      mimeType: file.mimetype,
      extension: path.extname(file.originalname).toLowerCase()
    };
  } catch (error) {
    // Clean up uploaded file if validation fails
    await deleteFile(file.path);
    throw error;
  }
}

/**
 * Create output file path for converted document
 */
export function createOutputFilePath(inputFileName, outputExtension) {
  const basename = path.basename(inputFileName, path.extname(inputFileName));
  return generateOutputPath(basename, outputExtension);
}

/**
 * Get file from temp storage
 */
export async function getFile(filePath) {
  try {
    const stats = await validateFileExists(filePath);
    const content = await fs.readFile(filePath);

    return {
      filePath,
      fileName: path.basename(filePath),
      sizeBytes: stats.size,
      content
    };
  } catch (error) {
    if (error instanceof ValidationError && error.code === 'FILE_NOT_FOUND') {
      throw new ValidationError(
        'File not found or has expired.',
        'FILE_NOT_FOUND'
      );
    }
    throw error;
  }
}

/**
 * Check if file exists and is not expired
 */
export async function fileExists(filePath, maxAgeMs = 3600000) {
  try {
    const stats = await fs.stat(filePath);
    const age = Date.now() - stats.mtimeMs;

    if (age > maxAgeMs) {
      logger.warn(`File expired: ${filePath} (age: ${Math.round(age / 1000)}s)`);
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Get file metadata
 */
export async function getFileMetadata(filePath) {
  try {
    const stats = await fs.stat(filePath);
    return {
      sizeBytes: stats.size,
      createdAt: stats.birthtime,
      modifiedAt: stats.mtime,
      age: Date.now() - stats.mtimeMs
    };
  } catch (error) {
    throw new ValidationError('Failed to get file metadata', 'FILE_ACCESS_ERROR');
  }
}

/**
 * Format file size to human-readable string
 */
export function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/**
 * Move file from source to destination
 */
export async function moveFile(sourcePath, destPath) {
  try {
    await fs.rename(sourcePath, destPath);
    logger.debug(`File moved: ${sourcePath} -> ${destPath}`);
  } catch (error) {
    // If rename fails (different filesystem), try copy + delete
    try {
      await fs.copyFile(sourcePath, destPath);
      await deleteFile(sourcePath);
      logger.debug(`File copied and deleted: ${sourcePath} -> ${destPath}`);
    } catch (copyError) {
      logger.error('Failed to move file:', copyError);
      throw new Error(`Failed to move file: ${copyError.message}`);
    }
  }
}

/**
 * Copy file from source to destination
 */
export async function copyFile(sourcePath, destPath) {
  try {
    await fs.copyFile(sourcePath, destPath);
    logger.debug(`File copied: ${sourcePath} -> ${destPath}`);
  } catch (error) {
    logger.error('Failed to copy file:', error);
    throw new Error(`Failed to copy file: ${error.message}`);
  }
}

export default {
  storeUploadedFile,
  createOutputFilePath,
  getFile,
  fileExists,
  getFileMetadata,
  formatFileSize,
  moveFile,
  copyFile
};
