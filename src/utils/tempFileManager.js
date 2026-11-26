/**
 * Temporary File Manager
 * Handles creation, tracking, and cleanup of temporary files
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../config/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Temporary directories
const PROJECT_ROOT = path.resolve(__dirname, '../..');
export const TEMP_BASE_DIR = path.join(PROJECT_ROOT, 'temp');
export const TEMP_UPLOADS_DIR = path.join(TEMP_BASE_DIR, 'uploads');
export const TEMP_OUTPUTS_DIR = path.join(TEMP_BASE_DIR, 'outputs');

/**
 * Initialize temporary directories
 */
export async function initializeTempDirectories() {
  try {
    await fs.mkdir(TEMP_BASE_DIR, { recursive: true });
    await fs.mkdir(TEMP_UPLOADS_DIR, { recursive: true });
    await fs.mkdir(TEMP_OUTPUTS_DIR, { recursive: true });
    logger.info('Temporary directories initialized');
  } catch (error) {
    logger.error('Failed to initialize temp directories:', error);
    throw error;
  }
}

/**
 * Generate unique temporary file path
 */
export function generateTempFilePath(directory, originalFilename) {
  const uuid = uuidv4();
  const ext = path.extname(originalFilename);
  const filename = `${uuid}${ext}`;
  return {
    filename,
    fullPath: path.join(directory, filename),
    uuid
  };
}

/**
 * Generate upload file path
 */
export function generateUploadPath(originalFilename) {
  return generateTempFilePath(TEMP_UPLOADS_DIR, originalFilename);
}

/**
 * Generate output file path
 */
export function generateOutputPath(originalFilename, outputExtension) {
  const uuid = uuidv4();
  const basename = path.basename(originalFilename, path.extname(originalFilename));
  const filename = `${uuid}${outputExtension}`;
  return {
    filename,
    fullPath: path.join(TEMP_OUTPUTS_DIR, filename),
    uuid
  };
}

/**
 * Get file age in milliseconds
 */
async function getFileAge(filePath) {
  try {
    const stats = await fs.stat(filePath);
    return Date.now() - stats.mtimeMs;
  } catch {
    return null;
  }
}

/**
 * Clean up expired files in a directory
 */
async function cleanupDirectory(directory, maxAgeMs) {
  try {
    const files = await fs.readdir(directory);
    let deletedCount = 0;
    let errorCount = 0;

    for (const file of files) {
      try {
        const filePath = path.join(directory, file);
        const age = await getFileAge(filePath);

        if (age && age > maxAgeMs) {
          await fs.unlink(filePath);
          deletedCount++;
          logger.debug(`Deleted expired file: ${file} (age: ${Math.round(age / 1000)}s)`);
        }
      } catch (error) {
        errorCount++;
        logger.warn(`Failed to delete file ${file}:`, error.message);
      }
    }

    return { deletedCount, errorCount };
  } catch (error) {
    logger.error(`Failed to clean directory ${directory}:`, error);
    return { deletedCount: 0, errorCount: 0 };
  }
}

/**
 * Clean up all expired temporary files
 */
export async function cleanupExpiredFiles(maxAgeMs = 3600000) { // Default: 1 hour
  logger.info('Starting temporary file cleanup...');
  
  const startTime = Date.now();
  
  const [uploadsResult, outputsResult] = await Promise.all([
    cleanupDirectory(TEMP_UPLOADS_DIR, maxAgeMs),
    cleanupDirectory(TEMP_OUTPUTS_DIR, maxAgeMs)
  ]);

  const totalDeleted = uploadsResult.deletedCount + outputsResult.deletedCount;
  const totalErrors = uploadsResult.errorCount + outputsResult.errorCount;
  const duration = Date.now() - startTime;

  logger.info(`Cleanup complete: ${totalDeleted} files deleted, ${totalErrors} errors, ${duration}ms`);

  return {
    totalDeleted,
    totalErrors,
    duration,
    uploads: uploadsResult,
    outputs: outputsResult
  };
}

/**
 * Delete specific file
 */
export async function deleteFile(filePath) {
  try {
    await fs.unlink(filePath);
    logger.debug(`Deleted file: ${filePath}`);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') {
      logger.warn(`Failed to delete file ${filePath}:`, error.message);
    }
    return false;
  }
}

/**
 * Delete conversion job files (both input and output)
 */
export async function deleteJobFiles(inputPath, outputPath) {
  const results = await Promise.allSettled([
    deleteFile(inputPath),
    outputPath ? deleteFile(outputPath) : Promise.resolve(true)
  ]);

  return {
    inputDeleted: results[0].status === 'fulfilled' && results[0].value,
    outputDeleted: results[1].status === 'fulfilled' && results[1].value
  };
}

/**
 * Get temporary directory statistics
 */
export async function getTempDirectoryStats() {
  try {
    const [uploadFiles, outputFiles] = await Promise.all([
      fs.readdir(TEMP_UPLOADS_DIR),
      fs.readdir(TEMP_OUTPUTS_DIR)
    ]);

    let uploadSize = 0;
    let outputSize = 0;

    for (const file of uploadFiles) {
      try {
        const stats = await fs.stat(path.join(TEMP_UPLOADS_DIR, file));
        uploadSize += stats.size;
      } catch {}
    }

    for (const file of outputFiles) {
      try {
        const stats = await fs.stat(path.join(TEMP_OUTPUTS_DIR, file));
        outputSize += stats.size;
      } catch {}
    }

    return {
      uploads: {
        count: uploadFiles.length,
        sizeBytes: uploadSize
      },
      outputs: {
        count: outputFiles.length,
        sizeBytes: outputSize
      },
      total: {
        count: uploadFiles.length + outputFiles.length,
        sizeBytes: uploadSize + outputSize
      }
    };
  } catch (error) {
    logger.error('Failed to get temp directory stats:', error);
    return null;
  }
}

export default {
  initializeTempDirectories,
  generateTempFilePath,
  generateUploadPath,
  generateOutputPath,
  cleanupExpiredFiles,
  deleteFile,
  deleteJobFiles,
  getTempDirectoryStats,
  TEMP_BASE_DIR,
  TEMP_UPLOADS_DIR,
  TEMP_OUTPUTS_DIR
};
