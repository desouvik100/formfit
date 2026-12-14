import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { verifyPremiumPurchase } from '../services/api';
import {
  DEFAULT_CATALOG,
  PRODUCT_IDS,
  hasNativeBilling,
  fetchStoreCatalog,
  launchPlayPurchase,
  queryOwnedPlayPurchases,
} from '../services/billingService';

const PREMIUM_STORAGE_KEY = '@formfit_premium_status';

const PremiumContext = createContext({
  isPremium: false,
  productId: null,
  productType: null,
  purchaseToken: null,
  verifiedAt: null,
  isLoading: true,
  hasNativeBilling: false,
  catalog: DEFAULT_CATALOG,
  purchasePlan: async () => {},
  restorePurchases: async () => {},
  verifyPurchase: async () => {},
  devUnlockPreview: async () => {},
  resetPremium: async () => {},
});

export const PremiumProvider = ({ children }) => {
  const [isPremium, setIsPremium] = useState(false);
  const [productId, setProductId] = useState(null);
  const [productType, setProductType] = useState(null);
  const [purchaseToken, setPurchaseToken] = useState(null);
  const [verifiedAt, setVerifiedAt] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [catalog, setCatalog] = useState(DEFAULT_CATALOG);

  useEffect(() => {
    initializeEntitlement();
  }, []);

  const initializeEntitlement = async () => {
    try {
      setIsLoading(true);
      const raw = await AsyncStorage.getItem(PREMIUM_STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        // Never allow simulated dev unlocks to carry over into production builds
        const validInCurrentBuild = __DEV__ ? !!data.isPremium : (!!data.isPremium && !data.simulated);
        setIsPremium(validInCurrentBuild);
        setProductId(validInCurrentBuild ? (data.productId || null) : null);
        setProductType(validInCurrentBuild ? (data.productType || null) : null);
        setPurchaseToken(validInCurrentBuild ? (data.purchaseToken || null) : null);
        setVerifiedAt(validInCurrentBuild ? (data.verifiedAt || null) : null);
      }

      if (hasNativeBilling) {
        const loadedCatalog = await fetchStoreCatalog();
        setCatalog(loadedCatalog);
      }
    } catch (err) {
      console.warn('Failed to initialize premium entitlement:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const persistEntitlement = async ({
    targetProductId,
    targetProductType = 'inapp',
    token = null,
    simulated = false,
  }) => {
    const state = {
      isPremium: true,
      productId: targetProductId,
      productType: targetProductType,
      purchaseToken: token,
      verifiedAt: Date.now(),
      simulated,
    };
    setIsPremium(true);
    setProductId(state.productId);
    setProductType(state.productType);
    setPurchaseToken(state.purchaseToken);
    setVerifiedAt(state.verifiedAt);
    await AsyncStorage.setItem(PREMIUM_STORAGE_KEY, JSON.stringify(state));
  };

  const verifyPurchase = async (
    token,
    targetProductId = PRODUCT_IDS.LIFETIME,
    targetProductType = 'inapp'
  ) => {
    const result = await verifyPremiumPurchase({
      purchaseToken: token,
      productId: targetProductId,
      productType: targetProductType,
    });

    if (result.success && result.data?.verified) {
      await persistEntitlement({
        targetProductId: result.data.productId || targetProductId,
        targetProductType: result.data.productType || targetProductType,
        token,
        simulated: false,
      });
      return { success: true };
    }

    throw new Error(result.message || 'Purchase verification could not be confirmed.');
  };

  /**
   * Real Google Play purchase flow -> verifies token with FormFit backend
   */
  const purchasePlan = async (plan) => {
    const purchase = await launchPlayPurchase(plan);
    await verifyPurchase(purchase.purchaseToken, purchase.productId, purchase.productType);
    return { success: true };
  };

  /**
   * Restore genuine Google Play purchases / active subscriptions
   */
  const restorePurchases = async () => {
    const owned = await queryOwnedPlayPurchases();
    if (!owned || owned.length === 0) {
      return { restored: false, reason: 'none_found' };
    }

    // Prefer lifetime first, otherwise newest active subscription
    const sorted = [...owned].sort((a, b) =>
      a.productId === PRODUCT_IDS.LIFETIME ? -1 : b.productId === PRODUCT_IDS.LIFETIME ? 1 : 0
    );

    for (const item of sorted) {
      try {
        const type = item.productId === PRODUCT_IDS.LIFETIME ? 'inapp' : 'subs';
        await verifyPurchase(item.purchaseToken, item.productId, type);
        return { restored: true, productId: item.productId };
      } catch {}
    }

    return { restored: false, reason: 'verification_failed' };
  };

  /**
   * Strictly gated to __DEV__ builds (Expo Go UI testing only)
   */
  const devUnlockPreview = async (mockProductId = PRODUCT_IDS.LIFETIME) => {
    if (!__DEV__) {
      throw new Error('Development preview unlock is disabled in production releases.');
    }
    await persistEntitlement({
      targetProductId: mockProductId,
      targetProductType: mockProductId === PRODUCT_IDS.LIFETIME ? 'inapp' : 'subs',
      token: null,
      simulated: true,
    });
    return { success: true };
  };

  const resetPremium = async () => {
    setIsPremium(false);
    setProductId(null);
    setProductType(null);
    setPurchaseToken(null);
    setVerifiedAt(null);
    await AsyncStorage.removeItem(PREMIUM_STORAGE_KEY);
  };

  return (
    <PremiumContext.Provider
      value={{
        isPremium,
        productId,
        productType,
        purchaseToken,
        verifiedAt,
        isLoading,
        hasNativeBilling,
        catalog,
        purchasePlan,
        restorePurchases,
        verifyPurchase,
        devUnlockPreview,
        resetPremium,
      }}
    >
      {children}
    </PremiumContext.Provider>
  );
};

export const usePremium = () => useContext(PremiumContext);
