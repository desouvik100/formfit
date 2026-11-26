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
const resolveProductType = (productId, explicitType) => {
  if (explicitType === 'subs' || explicitType === 'inapp') return explicitType;
  const lower = (productId || '').toLowerCase();
  if (
    lower.includes('monthly') ||
    lower.includes('yearly') ||
    lower.includes('annual') ||
    lower.includes('sub')
  ) {
    return 'subs';
  }
  return 'inapp';
};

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
    } else if (client.purchases?.products?.acknowledge) {
      await client.purchases.products.acknowledge({
        packageName,
        productId,
        token: purchaseToken,
        requestBody: {}
      });
    }
    logger.info({ productId, productType }, 'Google Play purchase acknowledged');
    return true;
  } catch (ackErr) {
    logger.warn({ err: ackErr, productId }, 'Purchase acknowledgement warning (non-fatal)');
    return false;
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
      // Try Subscriptions v2 API first (recommended by Google Play)
      if (client.purchases?.subscriptionsv2?.get) {
        const subRes = await client.purchases.subscriptionsv2.get({
          packageName,
          token: purchaseToken
        });
        const sub = subRes.data || {};
        const state = sub.subscriptionState;
        const activeStates = new Set([
          'SUBSCRIPTION_STATE_ACTIVE',
          'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'
        ]);
        const isActiveSub = activeStates.has(state);
        const latestLineItem = Array.isArray(sub.lineItems) ? sub.lineItems[0] : null;
        const expiryTime = latestLineItem?.expiryTime ? new Date(latestLineItem.expiryTime) : null;

        if (!isActiveSub) {
          throw new InvalidPurchaseError(`Subscription is not active (state: ${state || 'UNKNOWN'})`);
        }

        const isAcked = sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
        await acknowledgeIfNeeded(client, packageName, productId, purchaseToken, 'subs', isAcked);

        return {
          kind: sub.kind || 'androidpublisher#subscriptionPurchaseV2',
          purchaseState: GOOGLE_PLAY_PURCHASE_STATES.PURCHASED,
          purchaseTimeMillis: sub.startTime ? String(new Date(sub.startTime).getTime()) : String(Date.now()),
          expiryTimeMillis: expiryTime ? String(expiryTime.getTime()) : null,
          subscriptionExpiresAt: expiryTime,
          acknowledgementState: isAcked ? 1 : 0,
          orderId: sub.latestOrderId,
          subscriptionState: state
        };
      }

      // Fallback to v1 subscriptions API
      const legacySubRes = await client.purchases.subscriptions.get({
        packageName,
        subscriptionId: productId,
        token: purchaseToken
      });
      const legacySub = legacySubRes.data || {};
      const expiryMs = parseInt(legacySub.expiryTimeMillis || '0', 10);
      if (!expiryMs || expiryMs < Date.now()) {
        throw new InvalidPurchaseError('Subscription has expired or was canceled');
      }

      await acknowledgeIfNeeded(
        client,
        packageName,
        productId,
        purchaseToken,
        'subs',
        legacySub.acknowledgementState === 1
      );

      return {
        kind: legacySub.kind || 'androidpublisher#subscriptionPurchase',
        purchaseState: GOOGLE_PLAY_PURCHASE_STATES.PURCHASED,
        purchaseTimeMillis: legacySub.startTimeMillis || String(Date.now()),
        expiryTimeMillis: legacySub.expiryTimeMillis,
        subscriptionExpiresAt: new Date(expiryMs),
        acknowledgementState: legacySub.acknowledgementState ?? 1,
        orderId: legacySub.orderId,
        purchaseType: legacySub.purchaseType
      };
    }

    // One-time product purchase verification
    const response = await client.purchases.products.get({
      packageName,
      productId,
      token: purchaseToken
    });

    const data = response.data || {};
    if (data.purchaseState === GOOGLE_PLAY_PURCHASE_STATES.PURCHASED) {
      await acknowledgeIfNeeded(
        client,
        packageName,
        productId,
        purchaseToken,
        'inapp',
        data.acknowledgementState === 1
      );
    }

    logger.info({
      productId,
      purchaseState: data.purchaseState,
      orderId: data.orderId
    }, 'Google Play verification successful');

    return {
      ...data,
      subscriptionExpiresAt: null
    };
  } catch (error) {
    if (error instanceof InvalidPurchaseError) {
      throw error;
    }

    logger.error({
      err: error,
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
  const productType = resolveProductType(productId, explicitType);

  if (!config.features.premiumVerificationEnabled) {
    throw new FeatureDisabledError('Premium verification is currently disabled');
  }

  if (!isDatabaseHealthy()) {
    throw new DatabaseError('Database is not available for purchase verification');
  }

  const tokenHash = hashPurchaseToken(purchaseToken);

  try {
    // Return active cached verification when present and non-expired
    const existingVerification = await PurchaseVerification.findActiveVerification(tokenHash);

    if (existingVerification) {
      logger.info({
        tokenHash: tokenHash.substring(0, 8),
        productId
      }, 'Purchase already verified (cached result)');

      return {
        verified: true,
        cached: true,
        productId: existingVerification.productId,
        productType: existingVerification.productType || productType,
        purchaseDate: existingVerification.googleResponse?.purchaseTimeMillis
          ? new Date(parseInt(existingVerification.googleResponse.purchaseTimeMillis, 10))
          : existingVerification.verifiedAt,
        isActive: existingVerification.isActive,
        expiresAt: existingVerification.subscriptionExpiresAt || null
      };
    }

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

    const verification = new PurchaseVerification({
      purchaseTokenHash: tokenHash,
      productId,
      productType,
      packageName,
      purchaseState: googleResponse.purchaseState,
      isActive: true,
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
    });

    await verification.save();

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
    if (error instanceof FeatureDisabledError ||
        error instanceof InvalidPurchaseError ||
        error instanceof ExternalAPIError) {
      throw error;
    }

    if (error.code === 11000) {
      logger.warn({ tokenHash: tokenHash.substring(0, 8) }, 'Duplicate verification attempt');

      const existingVerification = await PurchaseVerification.findActiveVerification(tokenHash);
      if (existingVerification) {
        return {
          verified: true,
          cached: true,
          productId: existingVerification.productId,
          productType: existingVerification.productType || productType,
          purchaseDate: existingVerification.googleResponse?.purchaseTimeMillis
            ? new Date(parseInt(existingVerification.googleResponse.purchaseTimeMillis, 10))
            : existingVerification.verifiedAt,
          isActive: existingVerification.isActive,
          expiresAt: existingVerification.subscriptionExpiresAt || null
        };
      }
    }

    logger.error({ err: error }, 'Failed to verify purchase');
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
    if (isDatabaseHealthy()) {
      const tokenHash = hashPurchaseToken(purchaseToken.trim());
      const record = await PurchaseVerification.findActiveVerification(tokenHash);
      if (record) {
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
