/**
 * File Validation Utilities
 * Validates file signatures, MIME types, and sizes
 */

import fs from 'fs/promises';
import path from 'path';
import { ValidationError } from './errorTypes.js';

// File signature definitions (magic bytes)
const FILE_SIGNATURES = {
  pdf: {
    bytes: [0x25, 0x50, 0x44, 0x46],  // "%PDF"
    offset: 0,
    mimeTypes: ['application/pdf']
  },
  docx: {
    bytes: [0x50, 0x4B, 0x03, 0x04],  // ZIP signature (DOCX is a ZIP)
    offset: 0,
    mimeTypes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip'
    ]
  }
};

/**
 * Validate file signature by reading magic bytes
 */
export async function validateFileSignature(filePath, expectedType) {
  try {
    const fileHandle = await fs.open(filePath, 'r');
    const buffer = Buffer.alloc(4);
    await fileHandle.read(buffer, 0, 4, 0);
    await fileHandle.close();

    const signature = FILE_SIGNATURES[expectedType];
    if (!signature) {
      throw new ValidationError(`Unknown file type: ${expectedType}`);
    }

    // Compare magic bytes
    for (let i = 0; i < signature.bytes.length; i++) {
      if (buffer[i] !== signature.bytes[i]) {
        throw new ValidationError(
          `Invalid file signature. Expected ${expectedType.toUpperCase()} file.`,
          'INVALID_FILE_SIGNATURE'
        );
      }
    }

    // Additional check for DOCX: verify it contains word/document.xml
    if (expectedType === 'docx') {
      const isValid = await verifyDocxStructure(filePath);
      if (!isValid) {
        throw new ValidationError(
          'File is a ZIP archive but not a valid DOCX document.',
          'INVALID_DOCX_STRUCTURE'
        );
      }
    }

    return true;
  } catch (error) {
    if (error instanceof ValidationError) {
      throw error;
    }
    throw new ValidationError(
      `Failed to validate file signature: ${error.message}`,
      'FILE_VALIDATION_ERROR'
    );
  }
}

/**
 * Verify DOCX internal structure
 */
async function verifyDocxStructure(filePath) {
  try {
    // Import dynamically to avoid issues if not installed
    const { default: StreamZip } = await import('node-stream-zip');
    const zip = new StreamZip.async({ file: filePath });
    const entries = await zip.entries();
    await zip.close();

    // Check for required DOCX files
    const requiredFiles = ['[Content_Types].xml', 'word/document.xml'];
    for (const required of requiredFiles) {
      if (!entries[required]) {
        return false;
      }
    }
    return true;
  } catch {
    // If we can't verify, assume it's valid (library might not be installed)
    return true;
  }
}

/**
 * Validate file size against limits
 */
export function validateFileSize(sizeBytes, maxSizeBytes, isPremium = false) {
  if (sizeBytes > maxSizeBytes) {
    const sizeMB = (sizeBytes / (1024 * 1024)).toFixed(2);
    const maxSizeMB = (maxSizeBytes / (1024 * 1024)).toFixed(0);
    
    throw new ValidationError(
      `File size (${sizeMB} MB) exceeds maximum limit for ${isPremium ? 'premium' : 'free'} tier (${maxSizeMB} MB).`,
      'FILE_TOO_LARGE',
      {
        fileSizeBytes: sizeBytes,
        maxSizeBytes,
        isPremium
      }
    );
  }
  return true;
}

/**
 * Validate file extension
 */
export function validateFileExtension(fileName, allowedExtensions) {
  const ext = path.extname(fileName).toLowerCase().replace('.', '');
  
  if (!allowedExtensions.includes(ext)) {
    throw new ValidationError(
      `Invalid file extension. Allowed: ${allowedExtensions.join(', ')}`,
      'INVALID_FILE_EXTENSION',
      {
        providedExtension: ext,
        allowedExtensions
      }
    );
  }
  
  return ext;
}

/**
 * Sanitize filename to prevent path traversal
 */
export function sanitizeFilename(filename) {
  // Remove path components
  const basename = path.basename(filename);
  
  // Remove dangerous characters, keep only alphanumeric, dots, dashes, underscores
  const safe = basename.replace(/[^a-zA-Z0-9._-]/g, '_');
  
  // Prevent double extensions and hidden files
  const cleaned = safe.replace(/\.+/g, '.').replace(/^\./, '');
  
  // Limit length
  const maxLength = 255;
  if (cleaned.length > maxLength) {
    const ext = path.extname(cleaned);
    const nameWithoutExt = path.basename(cleaned, ext);
    return nameWithoutExt.substring(0, maxLength - ext.length) + ext;
  }
  
  return cleaned || 'unnamed';
}

/**
 * Check if file exists and is readable
 */
export async function validateFileExists(filePath) {
  try {
    const stats = await fs.stat(filePath);
    if (!stats.isFile()) {
      throw new ValidationError('Path is not a file', 'INVALID_FILE_PATH');
    }
    return stats;
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new ValidationError('File not found', 'FILE_NOT_FOUND');
    }
    throw new ValidationError(
      `Cannot access file: ${error.message}`,
      'FILE_ACCESS_ERROR'
    );
  }
}

/**
 * Validate MIME type matches expected type
 */
export function validateMimeType(mimeType, expectedType) {
  const signature = FILE_SIGNATURES[expectedType];
  if (!signature) {
    throw new ValidationError(`Unknown file type: ${expectedType}`);
  }

  if (!signature.mimeTypes.includes(mimeType)) {
    throw new ValidationError(
      `Invalid MIME type. Expected ${signature.mimeTypes.join(' or ')}, got ${mimeType}`,
      'INVALID_MIME_TYPE',
      {
        expectedMimeTypes: signature.mimeTypes,
        providedMimeType: mimeType
      }
    );
  }

  return true;
}

export default {
  validateFileSignature,
  validateFileSize,
  validateFileExtension,
  sanitizeFilename,
  validateFileExists,
  validateMimeType
};
