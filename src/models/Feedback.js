/**
 * Feedback model
 * Stores user feedback, bug reports, and feature requests
 */

import mongoose from 'mongoose';
import { FEEDBACK_CATEGORIES, TTL_PERIODS } from '../utils/constants.js';

const feedbackSchema = new mongoose.Schema({
  category: {
    type: String,
    required: true,
    enum: FEEDBACK_CATEGORIES,
    index: true
  },
  message: {
    type: String,
    required: true,
    minlength: 10,
    maxlength: 2000,
    trim: true
  },
  appVersion: {
    type: String,
    trim: true
  },
  deviceInfo: {
    platform: {
      type: String,
      lowercase: true,
      trim: true
    },
    osVersion: {
      type: String,
      trim: true
    },
    deviceModel: {
      type: String,
      trim: true
    }
  },
  processed: {
    type: Boolean,
    default: false,
    index: true
  },
  processorNotes: {
    type: String,
    trim: true
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: TTL_PERIODS.FEEDBACK_RETENTION_DAYS * 24 * 60 * 60, // 90 days in seconds
    index: true
  }
}, {
  timestamps: false // We're using createdAt manually for TTL
});

// Compound index for efficient querying
feedbackSchema.index({ category: 1, createdAt: -1 });
feedbackSchema.index({ processed: 1, createdAt: -1 });

// Virtual for age in days
feedbackSchema.virtual('ageInDays').get(function() {
  return Math.floor((Date.now() - this.createdAt) / (1000 * 60 * 60 * 24));
});

// Sanitize message before saving
feedbackSchema.pre('save', function(next) {
  // Remove any HTML tags
  this.message = this.message.replace(/<[^>]*>/g, '');
  
  // Remove multiple consecutive spaces
  this.message = this.message.replace(/\s+/g, ' ').trim();
  
  next();
});

// Instance method to mark as processed
feedbackSchema.methods.markAsProcessed = function(notes) {
  this.processed = true;
  this.processorNotes = notes;
  return this.save();
};

const Feedback = mongoose.model('Feedback', feedbackSchema);

export default Feedback;
