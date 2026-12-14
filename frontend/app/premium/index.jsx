/**
 * Premium Upgrade Screen
 * Encourage users to upgrade to premium
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
// import { LinearGradient } from 'expo-linear-gradient'; // TODO: Install expo-linear-gradient

export default function PremiumScreen() {
  const [selectedPlan, setSelectedPlan] = useState('monthly');
  const [loading, setLoading] = useState(false);

  const plans = {
    monthly: {
      price: '$2.99',
      period: '/month',
      savings: null,
      productId: 'premium_monthly',
    },
    annual: {
      price: '$24.99',
      period: '/year',
      savings: 'Save 30%',
      productId: 'premium_annual',
    },
  };

  const features = [
    { icon: '⚡', text: 'Unlimited conversions', free: '3/hour', premium: 'Unlimited' },
    { icon: '📦', text: 'File size limit', free: '25MB', premium: '100MB' },
    { icon: '🚫', text: 'Ads', free: 'Yes', premium: 'No ads' },
    { icon: '🔤', text: 'OCR operations', free: '5/day', premium: '50/day' },
    { icon: '📄', text: 'PDF operations', free: 'Basic', premium: 'All features' },
    { icon: '🎨', text: 'Templates', free: '5 basic', premium: '50+ premium' },
    { icon: '☁️', text: 'Cloud storage', free: '100MB', premium: '5GB' },
    { icon: '⚙️', text: 'Batch processing', free: '2 files', premium: '10 files' },
    { icon: '🎯', text: 'Priority support', free: '❌', premium: '✅' },
  ];

  const handlePurchase = async () => {
    setLoading(true);

    try {
      // TODO: Implement actual in-app purchase logic
      // For now, just simulate
      Alert.alert(
        'Purchase Successful!',
        'Welcome to FormFit Premium! All features unlocked.',
        [
          {
            text: 'OK',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (error) {
      Alert.alert('Purchase Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container}>
      {/* Header */}
      <View style={[styles.header, styles.headerGradient]}>
        <Text style={styles.headerIcon}>👑</Text>
        <Text style={styles.headerTitle}>Upgrade to Premium</Text>
        <Text style={styles.headerSubtitle}>
          Unlock all features and enjoy ad-free experience
        </Text>
      </LinearGradient>

      {/* Plan Selection */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Choose Your Plan</Text>

        <View style={styles.planButtons}>
          <TouchableOpacity
            style={[
              styles.planButton,
              selectedPlan === 'monthly' && styles.planButtonSelected,
            ]}
            onPress={() => setSelectedPlan('monthly')}
          >
            <Text style={styles.planPrice}>{plans.monthly.price}</Text>
            <Text style={styles.planPeriod}>{plans.monthly.period}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.planButton,
              selectedPlan === 'annual' && styles.planButtonSelected,
            ]}
            onPress={() => setSelectedPlan('annual')}
          >
            {plans.annual.savings && (
              <View style={styles.savingsBadge}>
                <Text style={styles.savingsText}>{plans.annual.savings}</Text>
              </View>
            )}
            <Text style={styles.planPrice}>{plans.annual.price}</Text>
            <Text style={styles.planPeriod}>{plans.annual.period}</Text>
            <Text style={styles.planNote}>Just $2.08/month</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Features Comparison */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>What You Get</Text>

        {features.map((feature, index) => (
          <View key={index} style={styles.featureRow}>
            <View style={styles.featureLeft}>
              <Text style={styles.featureIcon}>{feature.icon}</Text>
              <Text style={styles.featureText}>{feature.text}</Text>
            </View>
            <View style={styles.featureComparison}>
              <View style={styles.featureColumn}>
                <Text style={styles.featureLabel}>Free</Text>
                <Text style={styles.featureValue}>{feature.free}</Text>
              </View>
              <View style={styles.featureColumn}>
                <Text style={[styles.featureLabel, styles.premiumLabel]}>Premium</Text>
                <Text style={[styles.featureValue, styles.premiumValue]}>{feature.premium}</Text>
              </View>
            </View>
          </View>
        ))}
      </View>

      {/* CTA Button */}
      <TouchableOpacity
        style={[styles.ctaButton, loading && styles.ctaButtonDisabled]}
        onPress={handlePurchase}
        disabled={loading}
      >
        <View style={[styles.ctaGradient, styles.ctaGradientBg]}>
          <Text style={styles.ctaText}>
            {loading ? 'Processing...' : `Upgrade Now - ${plans[selectedPlan].price}`}
          </Text>
        </View>
      </TouchableOpacity>

      {/* Fine Print */}
      <Text style={styles.finePrint}>
        • Cancel anytime{'\n'}
        • Secure payment via Google Play{'\n'}
        • 7-day money-back guarantee{'\n'}
        • Instant access to all features
      </Text>

      {/* Restore Purchases */}
      <TouchableOpacity style={styles.restoreButton}>
        <Text style={styles.restoreText}>Restore Previous Purchases</Text>
      </TouchableOpacity>

      <View style={styles.spacer} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    padding: 32,
    alignItems: 'center',
  },
  headerGradient: {
    backgroundColor: '#6366F1',
  },
  headerIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
  },
  headerSubtitle: {
    fontSize: 16,
    color: '#E0E7FF',
    textAlign: 'center',
  },
  section: {
    padding: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 16,
  },
  planButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  planButton: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  planButtonSelected: {
    borderColor: '#6366F1',
    backgroundColor: '#EEF2FF',
  },
  savingsBadge: {
    position: 'absolute',
    top: -10,
    right: 10,
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  savingsText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  planPrice: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#111827',
  },
  planPeriod: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
  },
  planNote: {
    fontSize: 12,
    color: '#10B981',
    marginTop: 8,
    fontWeight: '600',
  },
  featureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  featureLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  featureIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  featureText: {
    fontSize: 16,
    color: '#111827',
    flex: 1,
  },
  featureComparison: {
    flexDirection: 'row',
    gap: 16,
  },
  featureColumn: {
    alignItems: 'center',
    minWidth: 60,
  },
  featureLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 4,
  },
  premiumLabel: {
    color: '#6366F1',
    fontWeight: '600',
  },
  featureValue: {
    fontSize: 14,
    color: '#111827',
  },
  premiumValue: {
    color: '#6366F1',
    fontWeight: '600',
  },
  ctaButton: {
    margin: 20,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#6366F1',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  ctaButtonDisabled: {
    opacity: 0.6,
  },
  ctaGradient: {
    padding: 20,
    alignItems: 'center',
  },
  ctaGradientBg: {
    backgroundColor: '#6366F1',
  },
  ctaText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  finePrint: {
    textAlign: 'center',
    color: '#6B7280',
    fontSize: 14,
    lineHeight: 22,
    paddingHorizontal: 20,
    marginTop: 16,
  },
  restoreButton: {
    padding: 16,
    alignItems: 'center',
  },
  restoreText: {
    color: '#6366F1',
    fontSize: 16,
    fontWeight: '600',
  },
  spacer: {
    height: 40,
  },
});
