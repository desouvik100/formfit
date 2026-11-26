/**
 * ConversionJob Model
 * Tracks asynchronous document conversion jobs
 */

import mongoose from 'mongoose';

const conversionJobSchema = new mongoose.Schema({
  jobId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  type: {
    type: String,
    required: true,
    enum: ['pdf-to-docx', 'docx-to-pdf']
  },
  status: {
    type: String,
    required: true,
    enum: ['pending', 'processing', 'completed', 'failed'],
    default: 'pending',
    index: true
  },
  originalFileName: {
    type: String,
    required: true
  },
  inputFilePath: {
    type: String,
    required: true
  },
  outputFilePath: {
    type: String
  },
  outputFileName: {
    type: String
  },
  inputSizeBytes: {
    type: Number,
    required: true
  },
  outputSizeBytes: {
    type: Number
  },
  errorMessage: {
    type: String
  },
  errorCode: {
    type: String
  },
  conversionTimeMs: {
    type: Number
  },
  metadata: {
    pageCount: Number,
    format: String,
    mimeType: String
  },
  createdAt: {
    type: Date,
    default: Date.now
    // Note: TTL index defined separately below
  },
  startedAt: {
    type: Date
  },
  completedAt: {
    type: Date
  }
});

// Indexes for performance
conversionJobSchema.index({ createdAt: 1 }, { expireAfterSeconds: 3600 }); // TTL: 1 hour
conversionJobSchema.index({ status: 1, createdAt: 1 });

// Virtual for formatted sizes
conversionJobSchema.virtual('inputSizeFormatted').get(function() {
  return formatFileSize(this.inputSizeBytes);
});

conversionJobSchema.virtual('outputSizeFormatted').get(function() {
  return this.outputSizeBytes ? formatFileSize(this.outputSizeBytes) : null;
});

// Helper function
function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

// Enable virtuals in JSON
conversionJobSchema.set('toJSON', { virtuals: true });
conversionJobSchema.set('toObject', { virtuals: true });

const ConversionJob = mongoose.model('ConversionJob', conversionJobSchema);

export default ConversionJob;
