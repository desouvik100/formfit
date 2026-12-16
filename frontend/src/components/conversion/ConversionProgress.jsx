import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function ConversionProgress({ progress, theme }) {
  if (!progress) return null;

  const getIcon = () => {
    switch (progress.stage) {
      case 'uploading':
        return 'cloud-upload-outline';
      case 'uploaded':
        return 'checkmark-circle-outline';
      case 'pending':
        return 'time-outline';
      case 'processing':
        return 'cog-outline';
      case 'downloading':
        return 'download-outline';
      case 'complete':
        return 'checkmark-circle';
      default:
        return 'ellipsis-horizontal-circle-outline';
    }
  };

  const getColor = () => {
    switch (progress.stage) {
      case 'complete':
        return '#10B981'; // Green
      case 'uploading':
      case 'downloading':
        return '#3B82F6'; // Blue
      case 'processing':
        return '#F59E0B'; // Amber
      default:
        return theme.textSecondary;
    }
  };

  const steps = ['connecting', 'uploading', 'processing', 'downloading', 'checking', 'saving'];
  const stage = ['uploaded', 'pending'].includes(progress.stage) ? 'processing' : progress.stage;
  const current = steps.indexOf(stage);
  return (
    <View accessibilityLiveRegion="polite" style={[styles.container, { backgroundColor: theme.surfaceSubtle }]}>
      <View style={styles.iconContainer}>
        {progress.stage !== 'complete' ? (
          <ActivityIndicator size="large" color={getColor()} />
        ) : (
          <Ionicons name={getIcon()} size={48} color={getColor()} />
        )}
      </View>

      {current >= 0 && (
        <View style={{ flexDirection: 'row', gap: 5, width: '100%', marginBottom: 14 }}>
          {steps.map((step, index) => (
            <View key={step} style={{ flex: 1, height: 4, borderRadius: 2,
              backgroundColor: theme.primary, opacity: index <= current ? 1 : 0.15 }} />
          ))}
        </View>
      )}
      <Text style={[styles.stage, { color: theme.text }]}>
        {progress.stage.charAt(0).toUpperCase() + progress.stage.slice(1)}
      </Text>

      {progress.message && (
        <Text style={[styles.message, { color: theme.textSecondary }]}>
          {progress.message}
        </Text>
      )}

      {progress.stage === 'processing' && (
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Large files may take longer. Keep this screen open.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    borderRadius: 16,
    alignItems: 'center',
    marginVertical: 16,
  },
  iconContainer: {
    marginBottom: 16,
  },
  stage: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  hint: {
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
    fontStyle: 'italic',
  },
});
