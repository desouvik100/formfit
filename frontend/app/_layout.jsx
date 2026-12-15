import { LanguageProvider } from '../src/context/Language';
import React, { useEffect, useRef, useCallback } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { Animated, Easing, Image, Linking, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { StorageProvider } from '../src/context/StorageContext';
import { PresetsProvider } from '../src/context/PresetsContext';
import { PremiumProvider, usePremium } from '../src/context/PremiumContext';
import { setFreeTier } from '../src/services/adService';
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

function LaunchIntro() {
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const scale = Math.min(1, width / 340);
  const progress = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = React.useState(true);

  useEffect(() => {
    if (reducedMotion || !visible) return;
    const finish = () => setVisible(false);
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 1400, easing: Easing.linear,
      useNativeDriver: true, isInteraction: false,
    });
    const fallback = setTimeout(finish, 1800);
    animation.start(({ finished }) => { if (finished) finish(); });
    return () => {
      clearTimeout(fallback);
      animation.stop();
    };
  }, [progress, reducedMotion, visible]);

  if (reducedMotion || !visible) return null;
  const slide = distance => progress.interpolate({
    inputRange: [0.12, 0.58], outputRange: [distance * scale, 0],
    easing: Easing.inOut(Easing.cubic), extrapolate: 'clamp',
  });
  const opacity = progress.interpolate({ inputRange: [0, 0.84, 1], outputRange: [1, 1, 0] });

  return (
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.intro, { opacity }]}>
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', direction: 'ltr',
        transform: [{ translateX: slide(106) }] }}>
        <View style={{ width: 64 * scale, alignItems: 'center' }}>
          <Image source={require('../assets/splash-icon.png')} fadeDuration={0}
            style={{ width: 128 * scale, height: 128 * scale, transform: [{ translateX: -4 * scale }] }} />
        </View>
        <View style={{ width: 212 * scale, overflow: 'hidden' }}>
          <Animated.Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit
            style={[styles.wordmark, { fontSize: 34 * scale, paddingLeft: 12 * scale,
              transform: [{ translateX: slide(-214) }] }]}>DocSahayak</Animated.Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function RootNavigation() {
  const { theme, isDark } = useTheme();
  const { isPremium, isLoading } = usePremium();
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
  }, []);
  useEffect(() => {
    setFreeTier(!isLoading && !isPremium);
  }, [isLoading, isPremium]);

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
      <LaunchIntro />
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
                <LanguageProvider><RootNavigation /></LanguageProvider>
              </PremiumProvider>
            </PresetsProvider>
          </StorageProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  intro: {
    ...StyleSheet.absoluteFillObject, zIndex: 10, backgroundColor: '#4338CA',
    alignItems: 'center', justifyContent: 'center',
  },
  wordmark: { color: '#FFFFFF', fontWeight: '800', letterSpacing: -1 },
  container: {
    flex: 1,
  },
});

