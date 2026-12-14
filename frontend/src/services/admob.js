/**
 * Re-export facade over unified adService.js so existing imports remain compatible
 */

export {
  TEST_AD_UNITS,
  hasNativeAdMob,
  initializeAdMob as initAdMob,
  initializeInterstitialAd as prepareInterstitial,
  initializeRewardedAd as prepareRewarded,
  showInterstitialAd as showInterstitialOnTransition,
  showRewardedAd,
  grantTemporaryAdFreePass,
  getTempAdFreeRemainingMinutes,
  isAdsSuppressed,
  getAdUnitId,
  subscribeAdState,
  trackOperation,
  grantSessionFeatureUnlock,
  hasSessionFeatureUnlock,
} from './adService';
