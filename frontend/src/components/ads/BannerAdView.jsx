import { trackAdEvent } from '../../services/analyticsService';
import React, { useCallback, useState } from 'react';
import { Keyboard, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { usePremium } from '../../context/PremiumContext';
import { getBanner, subscribeAdState } from '../../services/adService';

export default function BannerAdView({ compact = false }) {
  const { width, height } = useWindowDimensions();
  const { isPremium, isLoading } = usePremium();
  const [banner, setBanner] = useState(null);
  const [typing, setTyping] = useState(false);
  useFocusEffect(useCallback(() => {
    const refresh = () => setBanner(getBanner(compact));
    setTyping(Keyboard.isVisible());
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    refresh();
    const unsubscribe = subscribeAdState(refresh);
    return () => { unsubscribe(); show.remove(); hide.remove(); setBanner(null); };
  }, [compact]));
  if (typing || width < 320 || height < 520) return null;
  if (isPremium || isLoading || !banner?.id || !banner.Component) return null;
  const { Component, id, size } = banner;
  return (
    <View style={{ alignItems: 'center', paddingVertical: 12, minHeight: compact ? 74 : 90 }}>
      <Component onAdImpression={()=>trackAdEvent('banner_impression')} unitId={id} size={size} onAdFailedToLoad={() => setBanner(null)} />
    </View>
  );
}
