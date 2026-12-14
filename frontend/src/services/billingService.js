/**
 * FormFit Google Play Billing Service
 * Wraps react-native-iap / expo-iap safely so Expo Go never crashes,
 * while EAS Android development & Play Store production builds run real Play Billing v6+.
 */

import { Platform } from 'react-native';
import Constants from 'expo-constants';

export const PRODUCT_IDS = {
  LIFETIME: 'formfit_premium_lifetime',
  YEARLY: 'formfit_premium_yearly',
  MONTHLY: 'formfit_premium_monthly',
};

export const INAPP_SKUS = [PRODUCT_IDS.LIFETIME];
export const SUBSCRIPTION_SKUS = [PRODUCT_IDS.YEARLY, PRODUCT_IDS.MONTHLY];

export const DEFAULT_CATALOG = [
  {
    productId: PRODUCT_IDS.LIFETIME,
    type: 'inapp',
    title: 'Lifetime Studio Pass',
    subtitle: 'Pay once, keep Pro forever across devices',
    localizedPrice: '₹999',
    periodLabel: 'one-time',
    badge: 'BEST VALUE',
  },
  {
    productId: PRODUCT_IDS.YEARLY,
    type: 'subs',
    title: 'Annual Studio Pass',
    subtitle: 'Full Pro access, save 33% vs monthly',
    localizedPrice: '₹399',
    periodLabel: 'year',
    badge: null,
  },
  {
    productId: PRODUCT_IDS.MONTHLY,
    type: 'subs',
    title: 'Monthly Pass',
    subtitle: 'Flexible billing, cancel anytime',
    localizedPrice: '₹49',
    periodLabel: 'month',
    badge: null,
  },
];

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
    await iapModule.initConnection();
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

    const isOpenIapV17 = typeof iapModule.fetchProducts === 'function';
    const [products, subs] = await Promise.all([
      isOpenIapV17
        ? iapModule.fetchProducts({ skus: INAPP_SKUS, type: 'in-app' }).catch(() => [])
        : typeof iapModule.getProducts === 'function'
        ? iapModule.getProducts({ skus: INAPP_SKUS }).catch(() => [])
        : [],
      isOpenIapV17
        ? iapModule.fetchProducts({ skus: SUBSCRIPTION_SKUS, type: 'subs' }).catch(() => [])
        : typeof iapModule.getSubscriptions === 'function'
        ? iapModule.getSubscriptions({ skus: SUBSCRIPTION_SKUS }).catch(() => [])
        : [],
    ]);

    return DEFAULT_CATALOG.map((item) => {
      if (item.type === 'inapp') {
        const match = Array.isArray(products)
          ? products.find((p) => (p.id || p.productId) === item.productId)
          : null;
        const priceStr = match?.displayPrice || match?.localizedPrice;
        if (priceStr) {
          return { ...item, localizedPrice: priceStr, fromStore:true };
        }
      } else {
        const match = Array.isArray(subs)
          ? subs.find((s) => (s.id || s.productId) === item.productId)
          : null;
        // OpenIAP v17 format
        const v17Offer = match?.subscriptionOffers?.[0];
        if (v17Offer?.displayPrice || match?.displayPrice) {
          return {
            ...item,
            fromStore:true,
            localizedPrice: v17Offer?.displayPrice || match.displayPrice,
            offerToken: v17Offer?.offerTokenAndroid || v17Offer?.offerToken || null,
          };
        }
        // Legacy v12 fallback format
        const offer = match?.subscriptionOfferDetails?.[0];
        const phase = offer?.pricingPhases?.pricingPhaseList?.[0];
        if (phase?.formattedPrice) {
          return {
            ...item,
            fromStore:true,
            localizedPrice: phase.formattedPrice,
            offerToken: offer?.offerToken || null,
          };
        }
      }
      return item;
    });
  } catch (err) {
    console.warn('Failed to fetch Play Store catalog:', err?.message);
    return DEFAULT_CATALOG;
  }
};

/**
 * Launch Google Play purchase sheet and resolve with verified purchase token
 */
export const launchPlayPurchase = async (plan) => {
  if (!plan?.fromStore || process.env.EXPO_PUBLIC_PLAY_CHECKOUT !== 'true' ||
      (plan.type==='subs' && !plan.offerToken)) throw new Error('This offer is unavailable.');
  if (!hasNativeBilling) {
    throw new Error(
      'Google Play Billing requires an Android Play Store / EAS build and cannot run inside Expo Go.'
    );
  }

  const ready = await initBillingConnection();
  if (!ready) {
    throw new Error('Google Play Billing service is unavailable on this device.');
  }

  return new Promise(async (resolve, reject) => {
    let settled = false;
    const cleanup = (purchaseSub, errorSub) => {
      try { purchaseSub?.remove?.(); } catch {}
      try { errorSub?.remove?.(); } catch {}
    };

    const purchaseSub = iapModule.purchaseUpdatedListener(async (purchase) => {
      if (settled || purchase.productId !== plan.productId) return;
      settled = true;
      cleanup(purchaseSub, errorSub);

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

    const errorSub = iapModule.purchaseErrorListener((error) => {
      if (settled) return;
      settled = true;
      cleanup(purchaseSub, errorSub);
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

    try {
      const isOpenIapV17 = typeof iapModule.fetchProducts === 'function';
      if (isOpenIapV17) {
        if (plan.type === 'subs') {
          await iapModule.requestPurchase({
            type: 'subs',
            request: {
              google: {
                skus: [plan.productId],
                ...(plan.offerToken
                  ? { subscriptionOffers: [{ sku: plan.productId, offerToken: plan.offerToken }] }
                  : {}),
              },
            },
          });
        } else {
          await iapModule.requestPurchase({
            type: 'in-app',
            request: {
              google: { skus: [plan.productId] },
            },
          });
        }
      } else if (plan.type === 'subs' && typeof iapModule.requestSubscription === 'function') {
        const subParams = plan.offerToken
          ? { sku: plan.productId, subscriptionOffers: [{ sku: plan.productId, offerToken: plan.offerToken }] }
          : { sku: plan.productId };
        await iapModule.requestSubscription(subParams);
      } else {
        await iapModule.requestPurchase({ skus: [plan.productId] });
      }
    } catch (reqErr) {
      if (!settled) {
        settled = true;
        cleanup(purchaseSub, errorSub);
        reject(reqErr);
      }
    }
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
  if (!ready) return [];

  try {
    const purchases = await iapModule.getAvailablePurchases();
    return Array.isArray(purchases)
      ? purchases.filter((p) =>
          [...INAPP_SKUS, ...SUBSCRIPTION_SKUS].includes(p.productId)
        )
      : [];
  } catch (err) {
    console.warn('Restore purchases query warning:', err?.message);
    return [];
  }
};
