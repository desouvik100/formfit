import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Header from '../../src/components/common/Header';
import { useTheme } from '../../src/context/ThemeContext';
import { usePremium } from '../../src/context/PremiumContext';
import { BACKEND_URL } from '../../src/config/api';
import { openLink, subscriptionsUrl } from '../../src/services/support';

const features = [
  ['Photo and signature tools', 'Yes', 'Yes'],
  ['PDF editing and downloads', 'Yes', 'Yes'],
  ['Ad-free workspace', 'Pass¹', 'Always'],
  ['600 DPI photo export', 'Pass¹', 'Always'],
  ...(BACKEND_URL ? [['Word conversion upload', '25 MB', '100 MB']] : []),
];
const restoreMessages = {
  restored: 'Pro is active on this device.',
  empty: 'No purchases found. Check that Google Play is using the account you paid with.',
  pending: 'Payment is pending. Wait for Google Play to confirm, then restore again.',
  unverified: 'We could not verify your plan. Check the subscription in Google Play before paying again.',
  unavailable: 'Check your internet connection and Google Play account, then try again.',
};

export default function PremiumScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { status, isPremium, isLoading, busy, planLabel, catalog, restorePurchases, purchasePlan,
    canVerify, checkout, productType, expiresAt, refreshCatalog } = usePremium();
  const ink = { color: theme.text };
  const note = [s.note, { color: theme.textSecondary }];
  const link = [s.link, { color: theme.badgeText }];
  async function buy(plan) {
    try { if (await purchasePlan(plan)) Alert.alert('Welcome to Pro', 'Your purchase is verified.'); }
    catch (err) { Alert.alert('Google Play', err.message); }
  }
  async function restore() {
    const result = await restorePurchases();
    Alert.alert('Restore purchases', restoreMessages[result]);
  }
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <Header showBack title="Membership" />
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.hero}>
        <Ionicons name="sparkles" size={25} color="#BDF5DC" />
        <Text style={s.title}>{isLoading ? 'Checking plan…' : isPremium ? 'DocSahayak Pro · ' + planLabel : 'You’re on Free'}</Text>
        <Text style={s.subtitle}>{isPremium ? expiresAt ? 'Access through ' + new Date(expiresAt).toLocaleDateString()
          : 'Lifetime access' : 'Keep the tools you use every day. Choose Pro for ad-free editing and 600 DPI photos.'}</Text>
      </View>
      <View style={[s.card, { backgroundColor: theme.surface }]}>
        <View style={s.row}>
          <Text style={[s.feature, ink, s.bold]}>Included</Text>
          <Text style={[s.cell, ink, s.bold]}>Free</Text>
          <Text style={[s.cell, s.bold, { color: theme.badgeText }]}>Pro</Text>
        </View>
        {features.map(([name, free, pro]) => <View key={name} style={[s.row, { borderTopWidth: 1, borderColor: theme.border }]}>
          <Text style={[s.feature, ink]}>{name}</Text>
          <Text style={[s.cell, { color: theme.textSecondary }]}>{free}</Text>
          <Text style={[s.cell, s.bold, { color: theme.badgeText }]}>{pro}</Text>
        </View>)}
      </View>
      <Text style={note}>¹ When available, a rewarded video unlocks 600 DPI for the session and one hour without ads.</Text>
      {isPremium && productType === 'subs' &&
        <TouchableOpacity onPress={() => openLink(subscriptionsUrl)} style={s.button}>
          <Text style={s.label}>Manage in Google Play</Text>
        </TouchableOpacity>}
      {busy && <Text style={note}>Checking Google Play…</Text>}
      {!isPremium && !isLoading && !busy && <>
        {checkout && status !== 'empty' ? (
          <Text style={note}>{restoreMessages[status] || 'Check for existing purchases with Restore purchases.'}</Text>
        ) : catalog.length ? <>
          <Text style={[s.heading, ink]}>Choose a plan</Text>
          {catalog.map(plan => <TouchableOpacity key={plan.productId} onPress={() => buy(plan)} style={s.button}>
            <Text style={s.label}>{plan.title} · {plan.localizedPrice} per {plan.periodLabel}</Text>
          </TouchableOpacity>)}
          <Text style={note}>Google Play charges the displayed price each month or year until you cancel. Manage or cancel in Google Play. Reconnect daily to refresh Pro access.</Text>
        </> : <>
          <Text style={note}>{checkout ? 'No offers loaded. Check your Play account or connection.' :
            'Pro sales haven’t opened here yet. All Free tools remain available.'}</Text>
          {checkout && <TouchableOpacity onPress={refreshCatalog}><Text style={link}>Reload plans</Text></TouchableOpacity>}
        </>}
      </>}
      {canVerify && <TouchableOpacity disabled={busy || isLoading} onPress={restore}>
        <Text style={link}>Restore purchases</Text>
      </TouchableOpacity>}
      <TouchableOpacity onPress={() => router.push('/feedback')}><Text style={link}>Get membership help</Text></TouchableOpacity>
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  content: { padding: 18, gap: 14, paddingBottom: 48 },
  hero: { backgroundColor: '#1E1B4B', padding: 22, gap: 10, borderRadius: 22 },
  title: { color: 'white', fontWeight: '800', fontSize: 24 },
  subtitle: { color: '#E5DEFF', lineHeight: 21, fontSize: 15 },
  card: { paddingHorizontal: 14, borderRadius: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 15 },
  feature: { flex: 1.9, fontSize: 14, lineHeight: 19 },
  cell: { flex: 1, fontSize: 14, textAlign: 'center' },
  bold: { fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 20 },
  heading: { fontSize: 18, fontWeight: '700' },
  button: { backgroundColor: '#4338CA', borderRadius: 15, alignItems: 'center', padding: 16 },
  label: { fontWeight: '700', fontSize: 16, color: 'white' },
  link: { fontWeight: '600', fontSize: 15, textAlign: 'center', paddingVertical: 12 },
});
