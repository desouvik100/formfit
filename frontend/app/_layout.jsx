import React, { useEffect, useRef, useCallback } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { StorageProvider } from '../src/context/StorageContext';
import { PresetsProvider } from '../src/context/PresetsContext';
import { PremiumProvider, usePremium } from '../src/context/PremiumContext';
import { initAdMob, prepareInterstitial, prepareRewarded } from '../src/services/admob';
import { installGlobalErrorReporter } from '../src/services/analyticsService';
import { extractFileNameFromUri } from '../src/utils/fileUtils';

const isExternalDocumentUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const lower = url.toLowerCase();
  if (lower.startsWith('exp://') || lower.startsWith('http://') || lower.startsWith('https://')) {
    return false;
  }
  if (lower.startsWith('content://') || lower.startsWith('file://')) {
    return true;
  }
  return /\.(pdf|docx|doc)(\?|$)/i.test(lower);
};

function RootNavigation() {
  const { theme, isDark } = useTheme();
  const { isPremium } = usePremium();
  const router = useRouter();
  const handledUrlRef = useRef(null);

  const openExternalDocument = useCallback(
    (incomingUrl) => {
      if (!isExternalDocumentUrl(incomingUrl)) return;
      if (handledUrlRef.current === incomingUrl) return;
      handledUrlRef.current = incomingUrl;

      const fileName = extractFileNameFromUri(incomingUrl, 'Document');
      setTimeout(() => {
        router.push({
          pathname: '/studio/pdf-viewer',
          params: { uri: incomingUrl, name: fileName },
        });
      }, 120);
    },
    [router]
  );

  useEffect(() => {
    Linking.getInitialURL()
      .then((url) => {
        if (url) openExternalDocument(url);
      })
      .catch(() => {});

    const sub = Linking.addEventListener('url', ({ url }) => {
      if (url) openExternalDocument(url);
    });
    return () => sub?.remove?.();
  }, [openExternalDocument]);

  useEffect(() => {
    installGlobalErrorReporter();
    // Initialize AdMob and prepare interstitial + rewarded ads if free tier
    (async () => {
      await initAdMob();
      prepareInterstitial(isPremium);
      prepareRewarded(isPremium);
    })();
  }, [isPremium]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={theme.background} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="studio/passport"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/signature"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/compressor"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/pdf-merge"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/pdf-split"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/presets"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/pdf-to-docx"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/docx-to-pdf"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/pdf-viewer"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/pdf-to-images"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="studio/pdf-compress"
          options={{
            presentation: 'card',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="premium/index"
          options={{
            presentation: 'modal',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="feedback/index"
          options={{
            presentation: 'modal',
            headerShown: false,
          }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.container}>
      <SafeAreaProvider>
        <ThemeProvider>
          <StorageProvider>
            <PresetsProvider>
              <PremiumProvider>
                <RootNavigation />
              </PremiumProvider>
            </PresetsProvider>
          </StorageProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

