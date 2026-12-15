/**
 * DocSahayak Configuration Service
 * Remote config fetching with 1-hour caching per FRONTEND_INTEGRATION.md
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_ENDPOINTS, BACKEND_URL } from '../config/api';

const CONFIG_CACHE_KEY = 'app_config';
const CONFIG_CACHE_DURATION = 3600000; // 1 hour

export const getDefaultConfig = () => ({
  version: { minimum: '1.0.0', latest: '1.0.0', updateRequired: false },
  features: {
    passportPhoto: true,
    photoResize: true,
    signatureResize: true,
    imageCompression: true,
    pdfOperations: true,
    savedPresets: true,
    feedback: true,
    premiumVerification: true,
  },
  limits: {
    free: { maxImageSizeMB: 10, maxPdfSizeMB: 25, dailyOperations: 50 },
    premium: { maxImageSizeMB: 50, maxPdfSizeMB: 100, dailyOperations: -1 },
  },
  ads: {
    enabled: true,
    launchAdFrequency: 0,
    operationAdFrequency: 3,
    timing: {
      interstitialCooldownSeconds: 90,
    },
    placement: {
      allowDuringProcessing: false,
      showBeforeFeatureUse: false,
      showAfterSuccessfulOperation: true,
      showBannerOnHomeOnly: true,
    },
  },
  legal: {
    privacyPolicyUrl: BACKEND_URL + '/privacy',
    termsUrl: BACKEND_URL + '/terms',
  },
});

export const fetchAndCacheConfig = async () => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const response = await fetch(API_ENDPOINTS.CONFIG, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    clearTimeout(timeoutId);

    const result = await response.json();

    if (result.success && result.data) {
      const configData = {
        ...result.data,
        cachedAt: Date.now(),
      };

      await AsyncStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify(configData));
      return configData;
    }

    throw new Error('Failed to fetch config');
  } catch (error) {
    console.log('Config fetch error, falling back to cached/default config:', error?.message);
    return await getCachedConfig();
  }
};

export const getCachedConfig = async () => {
  try {
    const cached = await AsyncStorage.getItem(CONFIG_CACHE_KEY);
    if (cached) {
      const config = JSON.parse(cached);

      // Check if cache is still valid
      if (Date.now() - (config.cachedAt || 0) < CONFIG_CACHE_DURATION) {
        return config;
      }
    }
  } catch (error) {
    console.error('Cache read error:', error);
  }

  return getDefaultConfig();
};

