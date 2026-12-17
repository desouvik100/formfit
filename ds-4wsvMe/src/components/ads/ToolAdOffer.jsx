import React, { useCallback, useRef, useState } from 'react';
import { Alert, AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { usePremium } from '../../context/PremiumContext';
import { canOfferToolAd, showRewardedAd, subscribeAdState } from '../../services/adService';

export default function ToolAdOffer() {
  const path = usePathname();
  const { theme } = useTheme();
  const { isPremium, isLoading } = usePremium();
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const pending = useRef(null);
  const skipped = useRef(false);

  useFocusEffect(useCallback(() => {
    skipped.current = false;
    const refresh = () => setVisible(!skipped.current && canOfferToolAd(path, isPremium, isLoading));
    refresh();
    const off = subscribeAdState(refresh);
    return () => {
      off();
      pending.current?.abort();
      pending.current = null;
      setVisible(false);
      setLoading(false);
    };
  }, [path, isPremium, isLoading]));

  function dismiss() {
    skipped.current = true;
    pending.current?.abort();
    pending.current = null;
    setVisible(false);
    setLoading(false);
  }

  async function watch() {
    if (pending.current || !canOfferToolAd(path, isPremium, isLoading)) return;
    const request = new AbortController();
    pending.current = request;
    setLoading(true);
    const result = await showRewardedAd(request.signal);
    if (pending.current !== request) return;
    dismiss();
    if (AppState.currentState === 'background') return;
    if (result.rewarded) Alert.alert('Ad-free for one hour', '600 DPI photo export is also unlocked for this session.');
    else if (result.unavailable) Alert.alert('Ad unavailable', 'You can keep using this tool.');
  }

  if (!visible || isPremium || isLoading) return null;
  return (
    <View style={[styles.offer, { backgroundColor: theme.surfaceSubtle }]}>
      <View style={styles.copy}>
        <Text style={[styles.title, { color: theme.text }]}>1 hour ad-free</Text>
        <Text style={[styles.detail, { color: theme.textSecondary }]}>600 DPI this session</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" onPress={dismiss} style={styles.skip}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>{loading ? 'Cancel' : 'Skip'}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Watch one ad for one hour without ads and 600 DPI photo export this session"
        disabled={loading} onPress={watch} style={styles.watch}>
        {!loading && <Ionicons name="play" size={14} color="#fff" />}
        <Text style={[styles.label, { color: '#fff' }]}>{loading ? 'Loading…' : 'Watch ad'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  offer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginHorizontal: 14,
    marginBottom: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16 },
  copy: { flexGrow: 1, flexBasis: 118 },
  title: { fontWeight: '700', fontSize: 14 },
  detail: { fontSize: 12, marginTop: 2 },
  skip: { minHeight: 44, minWidth: 48, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  watch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    backgroundColor: '#4338CA', borderRadius: 12, paddingHorizontal: 10, minHeight: 44 },
  label: { fontWeight: '700', fontSize: 13 },
});
