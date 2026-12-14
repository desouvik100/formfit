/**
 * Rewarded Ad Button Component
 * Button to watch rewarded ads for extra conversions or ad-free time
 */

import React, { useState } from 'react';
import { TouchableOpacity, Text, View, StyleSheet, ActivityIndicator } from 'react-native';
import { showRewardedAd } from '../../services/adService';

export default function RewardedAdButton({ 
  rewardType = 'conversions', 
  onRewardGranted,
  style 
}) {
  const [loading, setLoading] = useState(false);

  const handleWatchAd = async () => {
    setLoading(true);

    try {
      const result = await showRewardedAd(rewardType);

      if (result.rewarded) {
        // User completed ad and earned reward
        if (onRewardGranted) {
          onRewardGranted(result.reward);
        }
      }
    } catch (error) {
      console.error('Failed to show rewarded ad:', error);
    } finally {
      setLoading(false);
    }
  };

  const buttonText = rewardType === 'conversions' 
    ? '📺 Watch Ad for +3 Conversions'
    : '📺 Watch Ad for 1 Hour Ad-Free';

  return (
    <TouchableOpacity
      style={[styles.button, style]}
      onPress={handleWatchAd}
      disabled={loading}
    >
      {loading ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <View style={styles.content}>
          <Text style={styles.icon}>🎁</Text>
          <Text style={styles.text}>{buttonText}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: '#10B981',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  icon: {
    fontSize: 20,
  },
  text: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
