import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Header from '../../src/components/common/Header';
import { useTheme } from '../../src/context/ThemeContext';
import { usePremium } from '../../src/context/PremiumContext';
import { BACKEND_URL } from '../../src/config/api';

export default function PremiumScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { isPremium, isLoading, hasNativeBilling, restorePurchases, purchasePlan, catalog } = usePremium();
  const [busy, setBusy] = useState(false);
  const plans = hasNativeBilling && BACKEND_URL.startsWith('https://') &&
    process.env.EXPO_PUBLIC_PLAY_CHECKOUT==='true' ?
    catalog.filter(p=>p.fromStore && (p.type==='inapp'||p.offerToken)) : [];
  async function buy(plan) {
    if(busy)return;
    setBusy(true);
    try { await purchasePlan(plan); Alert.alert('Pro is active'); }
    catch(e){Alert.alert('Purchase incomplete',e.message);}
    finally{setBusy(false);}
  }
  async function restore() {
    setBusy(true);
    try {
      const result = await restorePurchases();
      Alert.alert(result.restored ? 'Pro restored' :
        result.reason === 'none_found' ? 'No purchases found' : 'Could not verify your purchase');
    } catch {
      Alert.alert('Restore unavailable', 'Check your Google Play account and connection, then try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Header showBack title="FormFit Pro" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Ionicons name="sparkles" color="#FCD873" size={32} />
          <Text style={styles.title}>{isPremium ? 'Pro is active' : 'More control over photo exports'}</Text>
          <Text style={styles.detail}>600 DPI export and an ad-free workspace.</Text>
        </View>
        <Text style={[styles.heading, { color: theme.text }]}>Included for everyone</Text>
        {['Resize photos and clean signatures', 'Create, split and merge PDFs', 'Save and share without watching an ad'].map(label => (
          <View key={label} style={styles.row}>
            <Ionicons name="checkmark-circle" size={22} color={theme.success} />
            <Text style={{ flex: 1, color: theme.text, fontSize: 16 }}>{label}</Text>
          </View>
        ))}
        {!isLoading && !isPremium && plans.map(plan=>
          <TouchableOpacity key={plan.productId} disabled={busy} onPress={()=>buy(plan)} style={styles.button}>
            <Text style={styles.label}>{plan.title} · {plan.localizedPrice} / {plan.periodLabel}</Text>
          </TouchableOpacity>)}
        {!isPremium && plans.some(p=>p.type==='subs') &&
          <Text style={{color:theme.textSecondary}}>Subscriptions renew automatically until cancelled in Google Play. Check the final price and renewal terms before confirming.</Text>}
        {!isLoading && !isPremium && !plans.length && (
          <Text style={{ color: theme.textSecondary, lineHeight: 22 }}>New Pro purchases are unavailable in this build. You can keep using the free tools.</Text>
        )}
        <TouchableOpacity accessibilityRole="button" onPress={() => router.back()} style={styles.button}>
          <Text style={styles.label}>Back to tools</Text>
        </TouchableOpacity>
        {!!BACKEND_URL && hasNativeBilling && !isPremium && (
          <TouchableOpacity accessibilityRole="button" disabled={busy || isLoading} onPress={restore} style={styles.restore}>
            <Text style={{ color: theme.primary }}>{busy ? 'Checking Google Play…' : 'Restore purchases'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 18 },
  hero: { backgroundColor: '#231B49', padding: 24, gap: 14, borderRadius: 24 },
  title: { color: 'white', fontSize: 26, fontWeight: '800' },
  detail: { color: '#E0DAFA', fontSize: 16, lineHeight: 23 },
  heading: { fontSize: 19, fontWeight: '700', marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { backgroundColor: '#5530DA', padding: 16, borderRadius: 16, alignItems: 'center' },
  label: { color: 'white', fontSize: 16, fontWeight: '700' },
  restore: { alignItems: 'center', padding: 14 },
});
