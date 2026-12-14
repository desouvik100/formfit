/**
 * Centralized AdMob Unit IDs & Policy Configuration
 * Dev builds always resolve Google's official test ad unit IDs.
 * Production unit IDs are injected via Expo config (app.json extra.admob / env) or remote config.
 */

import Constants from 'expo-constants';

export const GOOGLE_TEST_AD_UNITS = {
  banner: 'ca-app-pub-3940256099942544/6300978111',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
};

export const AD_POLICY_DEFAULTS = {
  interstitialEveryNExports: 3,
  interstitialCooldownSeconds: 90,
};

const isValidProdUnit = (id) =>
  typeof id === 'string' && id.startsWith('ca-app-pub-') && !id.includes('XXXX');

export const resolveConfiguredAdUnitId = (type = 'banner', remoteConfig = null) => {
  const key = type === 'interstitial' || type === 'rewarded' ? type : 'banner';

  if (__DEV__) {
    return GOOGLE_TEST_AD_UNITS[key];
  }

  const extra = Constants.expoConfig?.extra?.admob || {};
  const envMap = {
    banner: process.env.EXPO_PUBLIC_ADMOB_BANNER_ID || extra.bannerId,
    interstitial: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ID || extra.interstitialId,
    rewarded: process.env.EXPO_PUBLIC_ADMOB_REWARDED_ID || extra.rewardedId,
  };

  if (isValidProdUnit(envMap[key])) {
    return envMap[key];
  }

  const remoteUnit = remoteConfig?.ads?.adUnits?.[key];
  if (isValidProdUnit(remoteUnit)) {
    return remoteUnit;
  }

  return null;
};
