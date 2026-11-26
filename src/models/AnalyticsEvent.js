/**
 * Analytics & Error Telemetry Mongoose Model
 * Stores tool conversion metrics, ad interaction events, and client/server error logs.
 * Records automatically expire after 90 days via MongoDB TTL index.
 */

import mongoose from 'mongoose';

const analyticsEventSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      required: true,
      enum: ['conversion', 'ad', 'error', 'lifecycle'],
      index: true
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true
    },
    tool: {
      type: String,
      trim: true,
      maxlength: 60,
      index: true
    },
    label: {
      type: String,
      trim: true,
      maxlength: 160
    },
    platform: {
      type: String,
      enum: ['android', 'ios', 'web', 'backend', 'unknown'],
      default: 'unknown'
    },
    appVersion: {
      type: String,
      trim: true,
      maxlength: 32
    },
    isPremium: {
      type: Boolean,
      default: false
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 60 * 60 * 24 * 90 // 90-day TTL retention
    }
  },
  {
    versionKey: false
  }
);

analyticsEventSchema.index({ category: 1, createdAt: -1 });
analyticsEventSchema.index({ tool: 1, createdAt: -1 });

export const AnalyticsEvent =
  mongoose.models.AnalyticsEvent || mongoose.model('AnalyticsEvent', analyticsEventSchema);

export default AnalyticsEvent;
