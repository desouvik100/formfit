/**
 * DocSahayak Google Play Billing Service
 * Wraps react-native-iap / expo-iap safely so Expo Go never crashes,
 * while EAS Android development & Play Store production builds run real Play Billing v6+.
 */

import { Platform } from 'react-native';
import Constants from 'expo-constants';

export const PRODUCT_IDS = {
  LIFETIME: 'docsahayak_premium_lifetime',
  YEARLY: 'docsahayak_premium_yearly',
  MONTHLY: 'docsahayak_premium_monthly',
};

export const INAPP_SKUS = [PRODUCT_IDS.LIFETIME];
export const SUBSCRIPTION_SKUS = [PRODUCT_IDS.YEARLY, PRODUCT_IDS.MONTHLY];

// Existing lifetime owners can restore. New sales use recurring base plans only.
export const DEFAULT_CATALOG = [
  { productId: PRODUCT_IDS.MONTHLY, type: 'subs', title: 'Monthly', periodLabel: 'month', period: 'P1M' },
  { productId: PRODUCT_IDS.YEARLY, type: 'subs', title: 'Yearly', periodLabel: 'year', period: 'P1Y' },
];

export function storePlans(subscriptions) {
  return DEFAULT_CATALOG.flatMap(plan => {
    const sub = subscriptions?.find(item => item.id === plan.productId);
    for (const offer of sub?.subscriptionOffers || []) {
      const phases = offer.pricingPhasesAndroid?.pricingPhaseList;
      const phase = phases?.[0];
      if (phases?.length === 1 && phase.billingPeriod === plan.period &&
          phase.recurrenceMode === 1 && phase.formattedPrice && offer.offerTokenAndroid &&
          !offer.installmentPlanDetailsAndroid) {
        return [{ ...plan, fromStore: true, localizedPrice: phase.formattedPrice, offerToken: offer.offerTokenAndroid }];
      }
    }
    return [];
  });
}

const isExpoGo =
  Boolean(globalThis?.expo?.modules?.ExpoGo) ||
  Constants.appOwnership === 'expo' ||
  Constants.executionEnvironment === 'storeClient';

let iapModule = null;
try {
  if (!isExpoGo && Platform.OS === 'android') {
    iapModule = require('react-native-iap');
  }
} catch {
  // react-native-iap is not linked in Expo Go; EAS builds include it once installed
}

export const hasNativeBilling = !isExpoGo && Platform.OS === 'android' && !!iapModule;

let connected = false;

export const initBillingConnection = async () => {
  if (!hasNativeBilling) return false;
  if (connected) return true;

  try {
    if (typeof iapModule.isNitroReady === 'function' && !iapModule.isNitroReady()) {
      return false;
    }
    if (!(await iapModule.initConnection())) return false;
    if (typeof iapModule.flushFailedPurchasesCachedAsPendingAndroid === 'function') {
      await iapModule.flushFailedPurchasesCachedAsPendingAndroid().catch(() => {});
    }
    connected = true;
    return true;
  } catch (err) {
    console.warn('Billing init connection warning:', err?.message);
    return false;
  }
};

export const fetchStoreCatalog = async () => {
  if (!hasNativeBilling) {
    return DEFAULT_CATALOG;
  }

  try {
    const ready = await initBillingConnection();
    if (!ready) {
      return DEFAULT_CATALOG;
    }

    const subs = await iapModule.fetchProducts({ skus: SUBSCRIPTION_SKUS, type: 'subs' });
    return storePlans(subs);
  } catch {
    return [];
  }
};

/**
 * Launch Google Play purchase sheet and resolve with verified purchase token
 */
export const launchPlayPurchase = async (plan) => {
  if (!plan?.fromStore || process.env.EXPO_PUBLIC_PLAY_CHECKOUT !== 'true' ||
      plan.type !== 'subs' || !SUBSCRIPTION_SKUS.includes(plan.productId) || !plan.offerToken) throw new Error('This offer is unavailable.');
  if (!hasNativeBilling) {
    throw new Error(
      'Google Play Billing requires an Android Play Store / EAS build and cannot run inside Expo Go.'
    );
  }

  const ready = await initBillingConnection();
  if (!ready) {
    throw new Error('Google Play Billing service is unavailable on this device.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer, purchaseSub, errorSub;
    const cleanup = () => {
      clearTimeout(timer);
      try { purchaseSub?.remove?.(); } catch {}
      try { errorSub?.remove?.(); } catch {}
    };

    purchaseSub = iapModule.purchaseUpdatedListener((purchase) => {
      if (settled || purchase.productId !== plan.productId) return;
      settled = true;
      cleanup();

      if (purchase.purchaseState !== 'purchased' || !purchase.purchaseToken) {
        reject(new Error('Purchase pending. Restore after Google Play confirms payment.'));
        return;
      }
      resolve({
        purchaseToken: purchase.purchaseToken,
        productId: purchase.productId || purchase.id,
        productType: plan.type,
        transactionId: purchase.transactionId || purchase.orderId || purchase.id,
      });
    });

    errorSub = iapModule.purchaseErrorListener((error) => {
      if (settled) return;
      settled = true;
      cleanup();
      const cancelled =
        error?.code === 'user-cancelled' ||
        error?.code === 'E_USER_CANCELLED' ||
        (typeof iapModule.isUserCancelledError === 'function' && iapModule.isUserCancelledError(error));
      if (cancelled) {
        reject(new Error('Purchase cancelled.'));
      } else {
        reject(new Error(error?.message || 'Google Play purchase failed.'));
      }
    });

    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Payment status unknown. Check Google Play, then restore purchases.'));
    }, 180000);
    Promise.resolve().then(() => iapModule.requestPurchase({
      type: 'subs',
      request: { google: {
        skus: [plan.productId],
        subscriptionOffers: [{ sku: plan.productId, offerToken: plan.offerToken }],
      } },
    })).catch(error => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    });
  });
};

/**
 * Query active purchases & subscriptions owned by the signed-in Google account
 */
export const queryOwnedPlayPurchases = async () => {
  if (!hasNativeBilling) {
    return [];
  }

  const ready = await initBillingConnection();
  if (!ready) throw new Error('Google Play is unavailable.');

  try {
    const purchases = await iapModule.getAvailablePurchases();
    if (!Array.isArray(purchases)) throw new Error('No Play response');
    return purchases.filter(p => [...INAPP_SKUS, ...SUBSCRIPTION_SKUS].includes(p.productId));
  } catch (err) {
    throw new Error('Unable to check Google Play purchases.');
  }
};
