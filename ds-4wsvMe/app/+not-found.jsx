import React, { useEffect } from 'react';
import { Linking, View, Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../src/context/ThemeContext';
import { extractFileNameFromUri } from '../src/utils/fileUtils';
import Button from '../src/components/common/Button';

export default function NotFoundScreen() {
  const { theme } = useTheme();
  const router = useRouter();

  useEffect(() => {
    Linking.getInitialURL()
      .then((url) => {
        if (url && (url.startsWith('content://') || url.startsWith('file://'))) {
          router.replace({
            pathname: '/studio/pdf-viewer',
            params: { uri: url, name: extractFileNameFromUri(url, 'Document') },
          });
        }
      })
      .catch(() => {});
  }, [router]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.text }]}>Screen Not Found</Text>
      <Text style={[styles.desc, { color: theme.textSecondary }]}>
        This screen does not exist or has been relocated.
      </Text>
      <Button
        title="Return Home"
        variant="primary"
        onPress={() => router.replace('/(tabs)')}
        style={{ marginTop: 16 }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
  },
  desc: {
    fontSize: 14,
    textAlign: 'center',
  },
});

