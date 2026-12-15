import { trackAdEvent } from '../../services/analyticsService';
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { usePremium } from '../../context/PremiumContext';
import { getBanner, subscribeAdState } from '../../services/adService';

export default function BannerAdView() {
  const { isPremium, isLoading } = usePremium();
  const [banner, setBanner] = useState(null);
  useFocusEffect(useCallback(() => {
    const refresh = () => setBanner(getBanner());
    refresh();
    const unsubscribe = subscribeAdState(refresh);
    return () => { unsubscribe(); setBanner(null); };
  }, []));
  if (isPremium || isLoading || !banner?.id || !banner.Component) return null;
  const { Component, id, size } = banner;
  return (
    <View style={{ alignItems: 'center', paddingVertical: 12 }}>
      <Component onAdImpression={()=>trackAdEvent('banner_impression')} unitId={id} size={size} onAdFailedToLoad={() => setBanner(null)} />
    </View>
  );
}
