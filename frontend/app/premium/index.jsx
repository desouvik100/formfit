import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Header from '../../src/components/common/Header';
import { useTheme } from '../../src/context/ThemeContext';
import { usePremium } from '../../src/context/PremiumContext';
import { BACKEND_URL } from '../../src/config/api';
import { openLink, subscriptionsUrl } from '../../src/services/support';
import { shadows } from '../../src/theme/spacing';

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

const tapHaptic = () => {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)?.catch?.(() => {});
  } catch {}
};

export default function PremiumScreen() {
  const { theme, isDark } = useTheme();
  const router = useRouter();
  const { status, isPremium, isLoading, busy, planLabel, catalog, restorePurchases, purchasePlan,
    canVerify, checkout, productType, expiresAt, refreshCatalog } = usePremium();
  const ink = { color: theme.text };
  const note = [s.note, { color: theme.textSecondary }];
  const link = [s.link, { color: theme.badgeText }];
  const proColumnTint = isDark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(67, 56, 202, 0.06)';

  async function buy(plan) {
    tapHaptic();
    try { if (await purchasePlan(plan)) Alert.alert('Welcome to Pro', 'Your purchase is verified.'); }
    catch (err) { Alert.alert('Google Play', err.message); }
  }
  async function restore() {
    tapHaptic();
    const result = await restorePurchases();
    Alert.alert('Restore purchases', restoreMessages[result]);
  }
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <Header showBack title="Membership" />
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <View style={[s.hero, shadows.elevated]}>
        <View pointerEvents="none" style={s.heroGlowTop} />
        <View pointerEvents="none" style={s.heroGlowBottom} />
        <View style={s.heroBadge}>
          <Ionicons name="sparkles" size={14} color="#BDF5DC" />
          <Text style={s.heroBadgeText}>{isPremium ? 'PRO ACTIVE' : 'DOCSAHAYAK PRO'}</Text>
        </View>
        <Text style={s.title}>{isLoading ? 'Checking plan…' : isPremium ? 'DocSahayak Pro · ' + planLabel : 'You’re on Free'}</Text>
        <Text style={s.subtitle}>{isPremium ? expiresAt ? 'Access through ' + new Date(expiresAt).toLocaleDateString()
          : 'Lifetime access' : 'Keep the tools you use every day. Choose Pro for ad-free editing and 600 DPI photos.'}</Text>
      </View>

      <View style={[s.card, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}>
        <View style={s.row}>
          <Text style={[s.feature, ink, s.bold]}>Included</Text>
          <Text style={[s.cell, ink, s.bold]}>Free</Text>
          <View style={[s.cell, s.proHeaderWrap]}>
            <View style={[s.proHeaderPill, { backgroundColor: theme.badgeBg }]}>
              <Text style={[s.proHeaderText, { color: theme.badgeText }]}>Pro</Text>
            </View>
          </View>
        </View>
        {features.map(([name, free, pro]) => (
          <View key={name} style={[s.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border }]}>
            <Text style={[s.feature, ink]}>{name}</Text>
            <Text style={[s.cell, { color: theme.textSecondary }]}>{free}</Text>
            <View style={[s.cell, s.proValueWrap, { backgroundColor: proColumnTint }]}>
              <Ionicons
                name={pro === 'Always' || pro === '100 MB' ? 'flash' : 'checkmark-circle'}
                size={14}
                color={theme.badgeText}
              />
              <Text style={[s.proValueText, { color: theme.badgeText }]}>{pro}</Text>
            </View>
          </View>
        ))}
      </View>

      <Text style={note}>¹ When available, a rewarded video unlocks 600 DPI for the session and one hour without ads.</Text>

      {isPremium && productType === 'subs' &&
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} onPress={() => openLink(subscriptionsUrl)}
          style={[s.button, { backgroundColor: theme.primary }]}>
          <Text style={s.label}>Manage in Google Play</Text>
        </TouchableOpacity>}

      {busy && <Text style={note}>Checking Google Play…</Text>}

      {!isPremium && !isLoading && !busy && <>
        {checkout && status !== 'empty' ? (
          <Text style={note}>{restoreMessages[status] || 'Check for existing purchases with Restore purchases.'}</Text>
        ) : catalog.length ? <>
          <Text style={[s.heading, ink]}>Choose a plan</Text>
          <View style={s.planList}>
            {catalog.map(plan => {
              const isBestValue = plan.productId === 'docsahayak_premium_yearly';
              return (
                <TouchableOpacity
                  key={plan.productId}
                  accessibilityRole="button"
                  activeOpacity={0.86}
                  onPress={() => buy(plan)}
                  style={[
                    s.planCard,
                    {
                      backgroundColor: isBestValue ? theme.primary : theme.surface,
                      borderColor: isBestValue ? theme.primary : theme.borderStrong,
                    },
                    shadows.subtle,
                  ]}
                >
                  <View style={s.planLeft}>
                    <View style={s.planTitleRow}>
                      <Text style={[s.planTitle, { color: isBestValue ? '#FFFFFF' : theme.text }]}>
                        {plan.title}
                      </Text>
                      {isBestValue && (
                        <View style={s.bestValueBadge}>
                          <Text style={s.bestValueText}>Best value</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[s.planPriceLine, { color: isBestValue ? '#E0E7FF' : theme.textSecondary }]}>
                      {plan.localizedPrice} per {plan.periodLabel}
                    </Text>
                  </View>
                  <View style={[s.planCtaPill, { backgroundColor: isBestValue ? '#D4F8E9' : theme.badgeBg }]}>
                    <Text style={[s.planCtaText, { color: isBestValue ? '#134336' : theme.badgeText }]}>
                      Choose
                    </Text>
                    <Ionicons name="arrow-forward" size={14} color={isBestValue ? '#134336' : theme.badgeText} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={note}>Google Play charges the displayed price each month or year until you cancel. Manage or cancel in Google Play. Reconnect daily to refresh Pro access.</Text>
        </> : <>
          <View style={[s.infoBanner, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <Ionicons name="information-circle-outline" size={19} color={theme.textSecondary} />
            <Text style={[note, { flex: 1 }]}>
              {checkout ? 'No offers loaded. Check your Play account or connection.' :
                'Pro sales haven’t opened here yet. All Free tools remain available.'}
            </Text>
          </View>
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
  hero: {
    backgroundColor: '#1E1B4B',
    padding: 22,
    gap: 10,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(165, 180, 252, 0.22)',
  },
  heroGlowTop: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: '#6366F1',
    opacity: 0.26,
    top: -65,
    right: -35,
  },
  heroGlowBottom: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#10B981',
    opacity: 0.14,
    bottom: -45,
    left: -25,
  },
  heroBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(189, 245, 220, 0.12)',
  },
  heroBadgeText: {
    color: '#BDF5DC',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  title: { color: 'white', fontWeight: '800', fontSize: 24, letterSpacing: -0.4 },
  subtitle: { color: '#E5DEFF', lineHeight: 21, fontSize: 15 },
  card: { paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 50 },
  feature: { flex: 1.85, fontSize: 13.5, lineHeight: 19, paddingVertical: 12 },
  cell: { flex: 1, fontSize: 13.5, textAlign: 'center' },
  proHeaderWrap: { alignItems: 'center', justifyContent: 'center' },
  proHeaderPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  proHeaderText: { fontSize: 12, fontWeight: '800' },
  proValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    alignSelf: 'stretch',
    paddingVertical: 12,
    borderRadius: 10,
    marginVertical: 4,
  },
  proValueText: { fontSize: 13, fontWeight: '700' },
  bold: { fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 20 },
  heading: { fontSize: 18, fontWeight: '800', marginTop: 4 },
  planList: { gap: 10 },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 18,
    borderWidth: 1.5,
  },
  planLeft: { flex: 1, gap: 4 },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  planTitle: { fontSize: 17, fontWeight: '800' },
  bestValueBadge: {
    backgroundColor: '#D4F8E9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  bestValueText: { color: '#134336', fontSize: 11, fontWeight: '800' },
  planPriceLine: { fontSize: 14, fontWeight: '600' },
  planCtaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  planCtaText: { fontSize: 13, fontWeight: '800' },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  button: { borderRadius: 15, alignItems: 'center', padding: 16 },
  label: { fontWeight: '700', fontSize: 16, color: 'white' },
  link: { fontWeight: '600', fontSize: 15, textAlign: 'center', paddingVertical: 10 },
});
