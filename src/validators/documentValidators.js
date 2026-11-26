/**
 * Document Conversion Validators
 * Zod schemas for document conversion requests
 */

import { z } from 'zod';

/**
 * Job ID validator (UUID v4 format)
 */
export const jobIdSchema = z.string().uuid({
  message: 'Invalid job ID format. Must be a valid UUID.'
});

/**
 * Conversion type validator
 */
export const conversionTypeSchema = z.enum(['pdf-to-docx', 'docx-to-pdf'], {
  errorMap: () => ({
    message: 'Invalid conversion type. Must be either "pdf-to-docx" or "docx-to-pdf".'
  })
});

/**
 * Job status validator
 */
export const jobStatusSchema = z.enum(['pending', 'processing', 'completed', 'failed'], {
  errorMap: () => ({
    message: 'Invalid job status.'
  })
});

/**
 * File metadata validator
 */
export const fileMetadataSchema = z.object({
  originalName: z.string().min(1).max(255),
  size: z.number().int().positive(),
  mimeType: z.string(),
  extension: z.string()
});

/**
 * Job query parameters validator
 */
export const jobQuerySchema = z.object({
  jobId: jobIdSchema
});

/**
 * Conversion options validator (for future use)
 */
export const conversionOptionsSchema = z.object({
  quality: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  preserveFormatting: z.boolean().optional().default(true),
  includeImages: z.boolean().optional().default(true)
}).optional();

/**
 * Job status response validator
 */
export const jobStatusResponseSchema = z.object({
  jobId: jobIdSchema,
  type: conversionTypeSchema,
  status: jobStatusSchema,
  originalFileName: z.string(),
  outputFileName: z.string().optional(),
  downloadUrl: z.string().optional(),
  inputSizeBytes: z.number().int().positive(),
  outputSizeBytes: z.number().int().positive().optional(),
  inputSizeFormatted: z.string(),
  outputSizeFormatted: z.string().optional(),
  conversionTimeMs: z.number().int().positive().optional(),
  errorMessage: z.string().optional(),
  errorCode: z.string().optional(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime()
});

export default {
  jobIdSchema,
  conversionTypeSchema,
  jobStatusSchema,
  fileMetadataSchema,
  jobQuerySchema,
  conversionOptionsSchema,
  jobStatusResponseSchema
};
