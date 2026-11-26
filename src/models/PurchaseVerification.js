/**
 * Purchase Verification model
 * Stores verified Google Play purchases (one-time & subscriptions) for premium features
 */

import mongoose from 'mongoose';
import { TTL_PERIODS } from '../utils/constants.js';

const purchaseVerificationSchema = new mongoose.Schema({
  purchaseTokenHash: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  productId: {
    type: String,
    required: true,
    index: true
  },
  productType: {
    type: String,
    enum: ['inapp', 'subs'],
    default: 'inapp'
  },
  packageName: {
    type: String,
    required: true
  },
  purchaseState: {
    type: Number,
    required: true,
    enum: [0, 1, 2], // 0: Purchased, 1: Canceled, 2: Pending
    index: true
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true
  },
  verifiedAt: {
    type: Date,
    default: Date.now
  },
  lastChecked: {
    type: Date,
    default: Date.now
  },
  subscriptionExpiresAt: {
    type: Date,
    default: null
  },
  expiresAt: {
    type: Date,
    // TTL index for re-verification cache cleanup after 30 days
    expires: TTL_PERIODS.PURCHASE_VERIFICATION_DAYS * 24 * 60 * 60,
    index: true
  },
  googleResponse: {
    kind: String,
    purchaseTimeMillis: String,
    expiryTimeMillis: String,
    purchaseState: Number,
    consumptionState: Number,
    orderId: String,
    purchaseType: Number,
    acknowledgementState: Number,
    subscriptionState: String
  }
}, {
  timestamps: true
});

// Compound indexes for efficient querying
purchaseVerificationSchema.index({ productId: 1, isActive: 1 });
purchaseVerificationSchema.index({ packageName: 1, purchaseState: 1 });
purchaseVerificationSchema.index({ purchaseTokenHash: 1, isActive: 1 });

// Instance method to mark as inactive (revoked/refunded/expired)
purchaseVerificationSchema.methods.markAsInactive = function(reason) {
  this.isActive = false;
  this.lastChecked = new Date();
  return this.save();
};

// Instance method to update verification
purchaseVerificationSchema.methods.updateVerification = function(googleData) {
  this.lastChecked = new Date();
  this.purchaseState = googleData.purchaseState;
  this.isActive = googleData.purchaseState === 0;
  this.googleResponse = googleData;
  return this.save();
};

// Static method to find active non-expired verification
purchaseVerificationSchema.statics.findActiveVerification = function(tokenHash) {
  return this.findOne({
    purchaseTokenHash: tokenHash,
    isActive: true,
    purchaseState: 0,
    $or: [
      { subscriptionExpiresAt: null },
      { subscriptionExpiresAt: { $exists: false } },
      { subscriptionExpiresAt: { $gt: new Date() } }
    ]
  });
};

const PurchaseVerification = mongoose.model('PurchaseVerification', purchaseVerificationSchema);

export default PurchaseVerification;
