import { config } from './environment.js';
import {
  FEEDBACK_CATEGORIES,
  SUPPORTED_IMAGE_FORMATS,
  FREE_TIER_LIMITS,
  PREMIUM_TIER_LIMITS
} from '../utils/constants.js';

export const getAppConfig = () => {
  return {
    version: {
      minimum: config.app.minVersion,
      latest: config.app.latestVersion,
      updateRequired: false
    },
    maintenance: {
      enabled: config.features.maintenanceMode,
      message: config.features.maintenanceMode
        ? 'We are performing scheduled maintenance. Please try again shortly.'
        : null
    },
    features: {
      passportPhoto: true,
      photoResize: true,
      signatureResize: true,
      imageCompression: true,
      pdfOperations: true,
      savedPresets: true,
      feedback: config.features.feedbackEnabled,
      premiumVerification: config.features.premiumVerificationEnabled
    },
    limits: {
      free: FREE_TIER_LIMITS,
      premium: PREMIUM_TIER_LIMITS
    },
    ads: {
      enabled: config.admob.enabled,

      // PRIMARY STRATEGY: Show ads BEFORE/BETWEEN features (ad-gated)
      strategy: 'ad_gated',

      // Ad-Gated Configuration
      adGated: {
        enabled: true,
        showBeforeFeatureUse: true,
        allowFreeUsesPerDay: 3,
        adType: 'interstitial',
        features: {
          passportPhoto: true,
          photoResize: true,
          signatureResize: true,
          imageCompression: true,
          pdfMerge: true,
          pdfSplit: true,
          imageToPdf: true,
          pdfCompress: true
        },
        message: {
          title: 'Watch ad to continue',
          description: 'Watch a short ad to use this feature for free',
          buttonText: 'Watch Ad & Continue',
          skipButton: 'Upgrade to Premium'
        }
      },

      // Frequency-Based Ads
      frequencyBased: {
        showOnLaunch: false,
        launchAdFrequency: 5,
        showAfterOperation: true,
        operationAdFrequency: 3,
        showInRecentDocuments: true
      },

      // Ad Providers
      adProviders: {
        banner: 'admob',
        interstitial: 'admob',
        rewarded: 'admob'
      },

      // Production AdMob Unit IDs injected via environment variables
      adUnits: {
        banner: config.admob.bannerId || null,
        interstitial: config.admob.interstitialId || null,
        rewarded: config.admob.rewardedId || null
      },

      // Ad Timing Rules
      timing: {
        interstitialCooldownSeconds: 90,
        bannerRefreshSeconds: 60,
        minSessionSeconds: 10,
        rewardedAdTimeout: 30,
        rewardedAdFreeMinutes: 60
      },

      // Ad Placement Configuration
      placement: {
        allowDuringProcessing: false,
        showBeforeFeatureUse: true,
        showAfterSuccessfulOperation: false,
        showOnSettingsScreen: true,
        showOnHelpScreen: true,
        showInFeatureList: true
      },

      // Daily Limits for Free Users
      dailyLimits: {
        enabled: true,
        freeUsesWithoutAds: 3,
        adsRequired: true,
        resetTime: '00:00'
      }
    },
    premium: {
      removeAds: true,
      unlimitedOperations: true,
      increasedFileSizeLimits: true,
      prioritySupport: true,

      // Canonical Google Play Console Product & Subscription IDs
      productIds: {
        lifetime: 'formfit_premium_lifetime',
        monthly: 'formfit_premium_monthly',
        yearly: 'formfit_premium_yearly'
      },

      // Reference Pricing (Localized prices fetched directly from Google Play Billing)
      pricing: {
        lifetime: {
          amount: 999,
          currency: 'INR',
          display: '₹999',
          description: 'One-time payment, lifetime access'
        },
        monthly: {
          amount: 49,
          currency: 'INR',
          display: '₹49/month',
          description: 'Cancel anytime'
        },
        yearly: {
          amount: 399,
          currency: 'INR',
          display: '₹399/year',
          description: 'Save 33% vs monthly'
        }
      },

      features: [
        'Skip ALL advertisements forever',
        'Instant access to all features',
        'Unlimited daily operations',
        'Larger file size limits (50MB images, 100MB PDFs)',
        'Ultra-fine 600 DPI exports & printable sheets',
        'Lifetime free updates'
      ],

      valueProposition: {
        headline: 'Never watch ads again!',
        subheadline: 'Use all features instantly, anytime',
        savings: 'Save hours of time every month'
      },

      promptTriggers: {
        afterFirstAd: true,
        afterThirdFeatureUse: true,
        onAdGate: true,
        onSettingsPage: true,
        afterPositiveExperience: true
      }
    },
    imageFormats: SUPPORTED_IMAGE_FORMATS,
    feedbackCategories: FEEDBACK_CATEGORIES,
    legal: {
      privacyPolicyUrl: config.app.privacyPolicyUrl,
      termsUrl: config.app.termsUrl
    }
  };
};

export default {
  getAppConfig
};

