import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, UIManager } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
import { useTheme } from '../../context/ThemeContext';
import {
  hasNativeAdMob,
  getAdUnitId,
  isAdsSuppressed,
  subscribeAdState,
} from '../../services/adService';
import { trackAdEvent } from '../../services/analyticsService';

let BannerAd = null;
let BannerAdSize = null;

try {
  const ads = require('react-native-google-mobile-ads');
  BannerAd = ads.BannerAd;
  BannerAdSize = ads.BannerAdSize;
} catch {}

const hasBannerView =
  hasNativeAdMob &&
  !!BannerAd &&
  !!BannerAdSize &&
  !!(
    UIManager.getViewManagerConfig?.('RNGoogleMobileAdsBannerView') ||
    UIManager.RNGoogleMobileAdsBannerView
  );

export const BannerAdView = () => {
  const { isPremium } = usePremium();
  const { theme } = useTheme();
  const [unitId, setUnitId] = useState(null);
  const [suppressed, setSuppressed] = useState(false);
  const [adFailed, setAdFailed] = useState(false);

  useEffect(() => {
    let active = true;

    const syncState = async () => {
      const hidden = await isAdsSuppressed(isPremium);
      const id = hidden ? null : await getAdUnitId('banner');
      if (active) {
        setSuppressed(hidden);
        setUnitId(id);
      }
    };

    syncState();
    const unsub = subscribeAdState(syncState);
    return () => {
      active = false;
      unsub();
    };
  }, [isPremium]);

  // 1. Never render ads for Premium users or active Rewarded Ad-Free passes
  if (isPremium || suppressed) {
    return null;
  }

  // 2. Render Native AdMob Adaptive Banner in custom/production builds
  if (hasBannerView && unitId && !adFailed) {
    return (
      <View style={[styles.container, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
        <BannerAd
          unitId={unitId}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          onAdLoaded={() => {
            trackAdEvent('banner_loaded', 'banner');
          }}
          onAdOpened={() => {
            trackAdEvent('banner_clicked', 'banner');
          }}
          onAdFailedToLoad={(error) => {
            console.log('Banner ad failed to load:', error?.message);
            trackAdEvent('banner_error', 'banner', { message: error?.message });
            setAdFailed(true);
          }}
        />
      </View>
    );
  }

  // 3. In production builds without an ad fill, collapse cleanly (never show raw test badges)
  if (!__DEV__) {
    return null;
  }

  // 4. Dev-only subtle preview strip inside Expo Go
  return (
    <View style={[styles.devBanner, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
      <Text style={[styles.devBannerBadge, { color: theme.textMuted }]}>DEV AD PREVIEW (BANNER SLOT)</Text>
      <Text style={[styles.devBannerText, { color: theme.textSecondary }]}>
        Hidden automatically for FormFit Pro & Rewarded Ad-Free passes.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 4,
  },
  devBanner: {
    width: '100%',
    paddingVertical: 6,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  devBannerBadge: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 1,
  },
  devBannerText: {
    fontSize: 10.5,
    textAlign: 'center',
  },
});

export default BannerAdView;
