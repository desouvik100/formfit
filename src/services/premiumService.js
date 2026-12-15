/**
 * Premium verification service
 * Handles Google Play purchase & subscription verification + purchase acknowledgement
 */

import crypto from 'crypto';
import PurchaseVerification from '../models/PurchaseVerification.js';
import { logger } from '../config/logger.js';
import { config } from '../config/environment.js';
import {
  DatabaseError,
  FeatureDisabledError,
  InvalidPurchaseError,
  ExternalAPIError
} from '../utils/errorTypes.js';
import { isDatabaseHealthy } from '../config/database.js';
import { GOOGLE_PLAY_PURCHASE_STATES, TTL_PERIODS } from '../utils/constants.js';

/**
 * Hash purchase token for privacy-preserving storage
 */
export const hashPurchaseToken = (purchaseToken) => {
  return crypto
    .createHash('sha256')
    .update(purchaseToken)
    .digest('hex');
};

/**
 * Infer whether a product ID is a subscription or one-time product
 */
const products = new Map([
  ['docsahayak_premium_monthly', 'subs'],
  ['docsahayak_premium_yearly', 'subs'],
  ['docsahayak_premium_lifetime', 'inapp'],
]);

/**
 * Initialize Google Play Developer API client
 */
const getGooglePlayClient = async () => {
  if (!config.googlePlay.isConfigured) {
    return null;
  }

  try {
    const { google } = await import('googleapis');
    const auth = new google.auth.JWT({
      email: config.googlePlay.serviceAccountEmail,
      key: config.googlePlay.privateKey.replace(/\\n/g, '\n'),
      scopes: ['https://www.googleapis.com/auth/androidpublisher']
    });

    return google.androidpublisher({
      version: 'v3',
      auth
    });
  } catch (error) {
    logger.error({ err: error }, 'Failed to initialize Google Play API client');
    return null;
  }
};

/**
 * Acknowledge purchase on Google Play if not yet acknowledged
 * (Prevents Google Play automatic refund after 3 days)
 */
const acknowledgeIfNeeded = async (client, packageName, productId, purchaseToken, productType, alreadyAcknowledged) => {
  if (alreadyAcknowledged) return true;
  try {
    if (productType === 'subs' && client.purchases?.subscriptions?.acknowledge) {
      await client.purchases.subscriptions.acknowledge({
        packageName,
        subscriptionId: productId,
        token: purchaseToken,
        requestBody: {}
      });
    } else if (productType === 'inapp' && client.purchases?.products?.acknowledge) {
      await client.purchases.products.acknowledge({
        packageName,
        productId,
        token: purchaseToken,
        requestBody: {}
      });
    } else throw new Error('Missing acknowledgement method');
    logger.info({ productId, productType }, 'Google Play purchase acknowledged');
    return true;
  } catch (ackErr) {
    logger.warn({ productId, status: ackErr.response?.status }, 'Acknowledgement failed');
    throw new ExternalAPIError('Could not confirm payment. Restore purchases to retry.', 'google_play');
  }
};

/**
 * Verify one-time or subscription purchase with Google Play Developer API
 */
const verifyWithGooglePlay = async (packageName, productId, purchaseToken, productType) => {
  const client = await getGooglePlayClient();

  if (!client) {
    throw new ExternalAPIError(
      'Google Play API is not configured. Unable to verify purchases.',
      'google_play'
    );
  }

  try {
    logger.info({ productId, packageName, productType }, 'Verifying purchase with Google Play API');

    if (productType === 'subs') {
      const { data: sub } = await client.purchases.subscriptionsv2.get({
        packageName, token: purchaseToken
      });
      const item = sub?.lineItems?.find(line => line.productId === productId);
      const expires = Date.parse(item?.expiryTime);
      // A cancelled plan remains usable until the paid period ends.
      if (!(expires > Date.now()) || ![
        'SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'
      ].includes(sub.subscriptionState)) {
        throw new InvalidPurchaseError('This subscription is not active for the selected plan.');
      }
      return {
        kind: sub.kind,
        purchaseState: GOOGLE_PLAY_PURCHASE_STATES.PURCHASED,
        purchaseTimeMillis: String(Date.parse(sub.startTime) || Date.now()),
        expiryTimeMillis: String(expires),
        subscriptionExpiresAt: new Date(expires),
        acknowledgementState: sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' ? 1 : 0,
        orderId: item.latestSuccessfulOrderId || sub.latestOrderId,
        subscriptionState: sub.subscriptionState
      };
    }

    // One-time product purchase verification
    const response = await client.purchases.products.get({
      packageName,
      productId,
      token: purchaseToken
    });

    const data = response.data || {};
    if (data.consumptionState === 1 || (data.productId && data.productId !== productId)) {
      throw new InvalidPurchaseError('Invalid one-time purchase');
    }
    return {
      ...data,
      subscriptionExpiresAt: null
    };
  } catch (error) {
    if (error instanceof InvalidPurchaseError) {
      throw error;
    }

    logger.error({
      productId,
      statusCode: error.response?.status
    }, 'Google Play API verification failed');

    if (error.response?.status === 404 || error.response?.status === 410) {
      throw new InvalidPurchaseError('Purchase not found, expired, or token is invalid');
    }

    if (error.response?.status === 401 || error.response?.status === 403) {
      throw new ExternalAPIError(
        'Google Play API authentication failed',
        'google_play'
      );
    }

    throw new ExternalAPIError(
      'Unable to verify purchase with Google Play',
      'google_play'
    );
  }
};

/**
 * Verify purchase or subscription token and persist state
 */
export const verifyPurchase = async (verificationData) => {
  const { purchaseToken, productId, packageName, productType: explicitType } = verificationData;
  const productType = products.get(productId);
  if (!productType || (explicitType && productType !== explicitType) ||
      !packageName || packageName !== config.googlePlay.packageName) {
    throw new InvalidPurchaseError('Unknown DocSahayak product or package');
  }

  if (!config.features.premiumVerificationEnabled) {
    throw new FeatureDisabledError('Premium verification is currently disabled');
  }

  if (!isDatabaseHealthy()) {
    throw new DatabaseError('Database is not available for purchase verification');
  }

  const tokenHash = hashPurchaseToken(purchaseToken);

  try {
    // Verify with Google Play API
    const googleResponse = await verifyWithGooglePlay(packageName, productId, purchaseToken, productType);

    if (googleResponse.purchaseState !== GOOGLE_PLAY_PURCHASE_STATES.PURCHASED) {
      logger.warn({
        purchaseState: googleResponse.purchaseState,
        productId
      }, 'Purchase is not in purchased state');

      throw new InvalidPurchaseError(
        'Purchase has been canceled, refunded, or is pending'
      );
    }

    // Persist the verified order before acknowledgement. A failed acknowledgement
    // remains retryable with the same token, including after an app restart.
    const record = {
      purchaseTokenHash: tokenHash,
      productId,
      productType,
      packageName,
      purchaseState: googleResponse.purchaseState,
      isActive: googleResponse.acknowledgementState === 1,
      verifiedAt: new Date(),
      lastChecked: new Date(),
      subscriptionExpiresAt: googleResponse.subscriptionExpiresAt || null,
      expiresAt: new Date(Date.now() + (TTL_PERIODS.PURCHASE_VERIFICATION_DAYS * 24 * 60 * 60 * 1000)),
      googleResponse: {
        kind: googleResponse.kind,
        purchaseTimeMillis: googleResponse.purchaseTimeMillis,
        expiryTimeMillis: googleResponse.expiryTimeMillis || null,
        purchaseState: googleResponse.purchaseState,
        consumptionState: googleResponse.consumptionState,
        orderId: googleResponse.orderId,
        purchaseType: googleResponse.purchaseType,
        acknowledgementState: googleResponse.acknowledgementState,
        subscriptionState: googleResponse.subscriptionState || null
      }
    };
    const verification = await PurchaseVerification.findOneAndUpdate(
      { purchaseTokenHash: tokenHash }, { $set: record },
      { new: true, upsert: true, runValidators: true }
    );
    if (!verification.isActive) {
      const client = await getGooglePlayClient();
      if (!client) throw new ExternalAPIError('Play unavailable', 'google_play');
      await acknowledgeIfNeeded(client, packageName, productId, purchaseToken, productType, false);
      verification.isActive = true;
      verification.googleResponse.acknowledgementState = 1;
      await verification.save();
    }

    logger.info({
      verificationId: verification._id,
      productId,
      productType
    }, 'Purchase verification stored successfully');

    return {
      verified: true,
      cached: false,
      productId: verification.productId,
      productType,
      purchaseDate: googleResponse.purchaseTimeMillis
        ? new Date(parseInt(googleResponse.purchaseTimeMillis, 10))
        : new Date(),
      isActive: verification.isActive,
      expiresAt: verification.subscriptionExpiresAt || null
    };
  } catch (error) {
    if (error instanceof InvalidPurchaseError) {
      await PurchaseVerification.updateOne({ purchaseTokenHash: tokenHash, productId },
        { $set: { isActive: false } }).catch(() => {});
    }
    if (error instanceof FeatureDisabledError ||
        error instanceof InvalidPurchaseError ||
        error instanceof ExternalAPIError) {
      throw error;
    }

    logger.error({ productId, code: error.code }, 'Failed to verify purchase');
    throw new DatabaseError('Failed to process purchase verification');
  }
};

/**
 * Lightweight entitlement check for request middleware (fail-closed)
 */
export const checkEntitlement = async (purchaseToken, productId = null) => {
  if (!purchaseToken || typeof purchaseToken !== 'string' || purchaseToken.trim().length < 10) {
    return { isPremium: false };
  }

  try {
    if (isDatabaseHealthy() && config.features.premiumVerificationEnabled && products.has(productId)) {
      const tokenHash = hashPurchaseToken(purchaseToken.trim());
      const record = await PurchaseVerification.findActiveVerification(tokenHash);
      const age = Date.now() - new Date(record?.lastChecked).getTime();
      if (record?.productId === productId && record.packageName === config.googlePlay.packageName &&
          record.productType === products.get(productId) && record.googleResponse?.acknowledgementState === 1 &&
          age >= 0 && age < 15 * 60 * 1000) {
        return { isPremium: true, productId: record.productId };
      }

      if (productId && config.googlePlay.isConfigured && config.features.premiumVerificationEnabled) {
        const res = await verifyPurchase({
          purchaseToken: purchaseToken.trim(),
          productId,
          packageName: config.googlePlay.packageName
        });
        return { isPremium: !!res.verified, productId: res.productId };
      }
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Entitlement check rejected token');
  }

  return { isPremium: false };
};

export const checkVerification = async (purchaseToken) => {
  if (!isDatabaseHealthy()) {
    throw new DatabaseError('Database is not available');
  }

  const tokenHash = hashPurchaseToken(purchaseToken);
  return await PurchaseVerification.findActiveVerification(tokenHash);
};

export default {
  verifyPurchase,
  checkEntitlement,
  checkVerification,
  hashPurchaseToken
};
