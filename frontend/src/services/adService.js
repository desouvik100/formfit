/**
 * Google AdMob Service
 * Manages ad initialization and display
 */

import mobileAds, {
  MaxAdContentRating,
  InterstitialAd,
  RewardedAd,
  BannerAd,
  BannerAdSize,
  TestIds,
  AdEventType,
  RewardedAdEventType,
} from 'react-native-google-mobile-ads';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Ad Unit IDs (use test IDs for development)
const AD_UNITS = __DEV__
  ? {
      banner: TestIds.BANNER,
      interstitial: TestIds.INTERSTITIAL,
      rewarded: TestIds.REWARDED,
    }
  : {
      banner: 'ca-app-pub-xxxxx/xxxxx', // Replace with your real IDs
      interstitial: 'ca-app-pub-xxxxx/xxxxx',
      rewarded: 'ca-app-pub-xxxxx/xxxxx',
    };

// Ad frequency management
const AD_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes between interstitials
const LAST_AD_SHOWN_KEY = 'last_ad_shown_timestamp';
const AD_FREE_UNTIL_KEY = 'ad_free_until';

let interstitialAd = null;
let rewardedAd = null;
let isInitialized = false;

/**
 * Initialize AdMob
 */
export const initializeAds = async () => {
  if (isInitialized) return true;

  try {
    await mobileAds().initialize();

    // Set ad request configuration
    await mobileAds().setRequestConfiguration({
      maxAdContentRating: MaxAdContentRating.PG,
      tagForChildDirectedTreatment: false,
      tagForUnderAgeOfConsent: false,
    });

    isInitialized = true;
    console.log('✅ AdMob initialized successfully');
    return true;
  } catch (error) {
    console.error('❌ AdMob initialization failed:', error);
    return false;
  }
};

/**
 * Check if user has premium (ad-free)
 */
export const isUserPremium = async () => {
  try {
    const premiumStatus = await AsyncStorage.getItem('user_premium');
    return premiumStatus === 'true';
  } catch (error) {
    return false;
  }
};

/**
 * Check if user has temporary ad-free (from rewarded ad)
 */
export const hasTemporaryAdFree = async () => {
  try {
    const adFreeUntil = await AsyncStorage.getItem(AD_FREE_UNTIL_KEY);
    if (!adFreeUntil) return false;

    const adFreeTimestamp = parseInt(adFreeUntil, 10);
    return Date.now() < adFreeTimestamp;
  } catch (error) {
    return false;
  }
};

/**
 * Check if enough time has passed since last ad
 */
const canShowAd = async () => {
  try {
    const lastAdShown = await AsyncStorage.getItem(LAST_AD_SHOWN_KEY);
    if (!lastAdShown) return true;

    const lastAdTimestamp = parseInt(lastAdShown, 10);
    const timeSinceLastAd = Date.now() - lastAdTimestamp;

    return timeSinceLastAd >= AD_COOLDOWN_MS;
  } catch (error) {
    return true;
  }
};

/**
 * Update last ad shown timestamp
 */
const updateLastAdShown = async () => {
  try {
    await AsyncStorage.setItem(LAST_AD_SHOWN_KEY, Date.now().toString());
  } catch (error) {
    console.error('Failed to update last ad shown:', error);
  }
};

/**
 * Load Interstitial Ad
 */
export const loadInterstitialAd = () => {
  return new Promise((resolve, reject) => {
    if (!isInitialized) {
      reject(new Error('AdMob not initialized'));
      return;
    }

    interstitialAd = InterstitialAd.createForAdRequest(AD_UNITS.interstitial);

    const unsubscribeLoaded = interstitialAd.addAdEventListener(
      AdEventType.LOADED,
      () => {
        console.log('✅ Interstitial ad loaded');
        unsubscribeLoaded();
        resolve(interstitialAd);
      }
    );

    const unsubscribeError = interstitialAd.addAdEventListener(
      AdEventType.ERROR,
      (error) => {
        console.error('❌ Interstitial ad failed to load:', error);
        unsubscribeError();
        reject(error);
      }
    );

    interstitialAd.load();
  });
};

/**
 * Show Interstitial Ad (after conversion completes)
 */
export const showInterstitialAd = async () => {
  try {
    // Check if user is premium or has temporary ad-free
    const isPremium = await isUserPremium();
    if (isPremium) {
      console.log('⏭️ Skipping ad (premium user)');
      return { shown: false, reason: 'premium' };
    }

    const hasAdFree = await hasTemporaryAdFree();
    if (hasAdFree) {
      console.log('⏭️ Skipping ad (temporary ad-free)');
      return { shown: false, reason: 'ad_free' };
    }

    // Check cooldown
    const canShow = await canShowAd();
    if (!canShow) {
      console.log('⏭️ Skipping ad (cooldown)');
      return { shown: false, reason: 'cooldown' };
    }

    // Load and show ad
    await loadInterstitialAd();

    return new Promise((resolve) => {
      const unsubscribeDismissed = interstitialAd.addAdEventListener(
        AdEventType.CLOSED,
        () => {
          console.log('✅ Interstitial ad closed');
          unsubscribeDismissed();
          updateLastAdShown();
          resolve({ shown: true, completed: true });
        }
      );

      interstitialAd.show();
    });
  } catch (error) {
    console.error('❌ Failed to show interstitial ad:', error);
    return { shown: false, reason: 'error', error };
  }
};

/**
 * Load Rewarded Ad
 */
export const loadRewardedAd = () => {
  return new Promise((resolve, reject) => {
    if (!isInitialized) {
      reject(new Error('AdMob not initialized'));
      return;
    }

    rewardedAd = RewardedAd.createForAdRequest(AD_UNITS.rewarded);

    const unsubscribeLoaded = rewardedAd.addAdEventListener(
      RewardedAdEventType.LOADED,
      () => {
        console.log('✅ Rewarded ad loaded');
        unsubscribeLoaded();
        resolve(rewardedAd);
      }
    );

    const unsubscribeError = rewardedAd.addAdEventListener(
      RewardedAdEventType.ERROR,
      (error) => {
        console.error('❌ Rewarded ad failed to load:', error);
        unsubscribeError();
        reject(error);
      }
    );

    rewardedAd.load();
  });
};

/**
 * Show Rewarded Ad (watch ad for extra conversions or ad-free time)
 */
export const showRewardedAd = async (rewardType = 'conversions') => {
  try {
    await loadRewardedAd();

    return new Promise((resolve) => {
      let rewarded = false;

      const unsubscribeEarned = rewardedAd.addAdEventListener(
        RewardedAdEventType.EARNED_REWARD,
        (reward) => {
          console.log('✅ User earned reward:', reward);
          rewarded = true;
        }
      );

      const unsubscribeClosed = rewardedAd.addAdEventListener(
        AdEventType.CLOSED,
        async () => {
          console.log('✅ Rewarded ad closed');
          unsubscribeEarned();
          unsubscribeClosed();

          if (rewarded) {
            // Grant reward based on type
            if (rewardType === 'conversions') {
              // Grant 3 extra conversions
              await grantExtraConversions(3);
              resolve({ shown: true, rewarded: true, reward: '3 conversions' });
            } else if (rewardType === 'ad_free') {
              // Grant 1 hour ad-free
              await grantTemporaryAdFree(60); // 60 minutes
              resolve({ shown: true, rewarded: true, reward: '1 hour ad-free' });
            }
          } else {
            resolve({ shown: true, rewarded: false });
          }
        }
      );

      rewardedAd.show();
    });
  } catch (error) {
    console.error('❌ Failed to show rewarded ad:', error);
    return { shown: false, rewarded: false, error };
  }
};

/**
 * Grant extra conversions to user
 */
const grantExtraConversions = async (count) => {
  try {
    const currentExtra = await AsyncStorage.getItem('extra_conversions');
    const extraCount = currentExtra ? parseInt(currentExtra, 10) : 0;
    await AsyncStorage.setItem('extra_conversions', (extraCount + count).toString());
    console.log(`✅ Granted ${count} extra conversions`);
  } catch (error) {
    console.error('Failed to grant extra conversions:', error);
  }
};

/**
 * Grant temporary ad-free period
 */
const grantTemporaryAdFree = async (minutes) => {
  try {
    const adFreeUntil = Date.now() + minutes * 60 * 1000;
    await AsyncStorage.setItem(AD_FREE_UNTIL_KEY, adFreeUntil.toString());
    console.log(`✅ Granted ${minutes} minutes of ad-free`);
  } catch (error) {
    console.error('Failed to grant ad-free:', error);
  }
};

/**
 * Get extra conversions count
 */
export const getExtraConversions = async () => {
  try {
    const extra = await AsyncStorage.getItem('extra_conversions');
    return extra ? parseInt(extra, 10) : 0;
  } catch (error) {
    return 0;
  }
};

/**
 * Use one extra conversion
 */
export const useExtraConversion = async () => {
  try {
    const extra = await getExtraConversions();
    if (extra > 0) {
      await AsyncStorage.setItem('extra_conversions', (extra - 1).toString());
      return true;
    }
    return false;
  } catch (error) {
    return false;
  }
};

/**
 * Banner Ad Unit ID
 */
export const getBannerAdUnitId = () => AD_UNITS.banner;

/**
 * Export BannerAdSize for use in components
 */
export { BannerAd, BannerAdSize };

export default {
  initializeAds,
  showInterstitialAd,
  showRewardedAd,
  isUserPremium,
  hasTemporaryAdFree,
  getExtraConversions,
  useExtraConversion,
  getBannerAdUnitId,
  BannerAd,
  BannerAdSize,
};
