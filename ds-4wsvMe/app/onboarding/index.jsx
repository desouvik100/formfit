/**
 * Onboarding Flow
 * First-time user tutorial
 */

import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../src/context/ThemeContext';

const slides = [
  {
    id: 'photo',
    eyebrow: '01 / PHOTO & ID STUDIO',
    title: 'Create Perfect Documents',
    description:
      'Capture and edit photos for passports, visas, and official forms with exact KB limits and DPI control.',
    accent: '#4338CA',
    pillBg: '#D4F8E9',
    pillText: '#134336',
    badge: '50 KB · 300 DPI',
    icon: 'person-circle-outline',
  },
  {
    id: 'pdf',
    eyebrow: '02 / OFFLINE PDF SUITE',
    title: 'Work with PDFs',
    description:
      'Merge documents, split pages, shrink file sizes, or turn camera scans into clean PDFs offline.',
    accent: '#6D28D9',
    pillBg: '#EFEAFF',
    pillText: '#3730A3',
    badge: 'Merge · Split · Scan',
    icon: 'documents-outline',
  },
  {
    id: 'privacy',
    eyebrow: '03 / ON-DEVICE PRIVACY',
    title: 'Privacy First',
    description:
      'Photos and PDF edits stay on your phone. Word conversions only upload files after you confirm.',
    accent: '#059669',
    pillBg: '#E3F6EE',
    pillText: '#065F46',
    badge: 'Local-first workspace',
    icon: 'shield-checkmark-outline',
  },
];

function SlideArtwork({ slide, isDark }) {
  const cardBg = isDark ? '#1A1C2B' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(17,24,39,0.06)';
  const subtleLine = isDark ? 'rgba(255,255,255,0.12)' : '#E5E7EB';

  return (
    <View style={[styles.artworkStage, { backgroundColor: '#241D4B' }]}>
      <View style={[styles.glowOrbTop, { backgroundColor: slide.accent }]} />
      <View style={styles.glowOrbBottom} />

      <View style={[styles.mockCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
        {slide.id === 'photo' && (
          <View style={styles.mockPhotoFrame}>
            <View style={styles.cropCornerTL} />
            <View style={styles.cropCornerTR} />
            <View style={styles.cropCornerBL} />
            <View style={styles.cropCornerBR} />
            <Ionicons name="person" size={56} color={slide.accent} />
          </View>
        )}

        {slide.id === 'pdf' && (
          <View style={styles.mockPdfStack}>
            <View style={[styles.mockPdfBack, { backgroundColor: isDark ? '#272A3F' : '#F3F4F6' }]} />
            <View style={[styles.mockPdfFront, { backgroundColor: isDark ? '#232638' : '#F8FAFC', borderColor: cardBorder }]}>
              <View style={[styles.mockPdfBar, { width: '58%', backgroundColor: slide.accent }]} />
              <View style={[styles.mockPdfBar, { width: '88%', backgroundColor: subtleLine }]} />
              <View style={[styles.mockPdfBar, { width: '74%', backgroundColor: subtleLine }]} />
              <View style={[styles.mockPdfBar, { width: '46%', backgroundColor: subtleLine }]} />
            </View>
          </View>
        )}

        {slide.id === 'privacy' && (
          <View style={[styles.mockShieldRing, { backgroundColor: 'rgba(16, 185, 129, 0.14)' }]}>
            <View style={[styles.mockShieldInner, { backgroundColor: 'rgba(16, 185, 129, 0.22)' }]}>
              <Ionicons name="shield-checkmark" size={48} color="#10B981" />
            </View>
          </View>
        )}

        <View style={[styles.mockBadge, { backgroundColor: slide.pillBg }]}>
          <Ionicons name={slide.icon} size={14} color={slide.pillText} />
          <Text style={[styles.mockBadgeText, { color: slide.pillText }]}>{slide.badge}</Text>
        </View>
      </View>
    </View>
  );
}

const triggerHaptic = () => {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)?.catch?.(() => {});
  } catch {}
};

export default function OnboardingScreen() {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = useState(0);
  const scrollViewRef = useRef(null);

  const handleNext = () => {
    triggerHaptic();
    if (currentIndex < slides.length - 1) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      scrollViewRef.current?.scrollTo({
        x: width * nextIndex,
        animated: true,
      });
    } else {
      handleComplete();
    }
  };

  const handleSkip = () => {
    triggerHaptic();
    handleComplete();
  };

  const handleComplete = async () => {
    try {
      await AsyncStorage.setItem('onboarding_completed', 'true');
      router.replace('/');
    } catch (error) {
      console.error('Failed to save onboarding status:', error);
      router.replace('/');
    }
  };

  const handleScroll = (event) => {
    if (!width) return;
    const scrollPosition = event.nativeEvent.contentOffset.x;
    const index = Math.max(0, Math.min(slides.length - 1, Math.round(scrollPosition / width)));
    setCurrentIndex(index);
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <View style={styles.topBar}>
        <View style={[styles.stepPill, { backgroundColor: theme.badgeBg }]}>
          <Text style={[styles.stepPillText, { color: theme.badgeText }]}>
            {currentIndex + 1} / {slides.length}
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.skipButton}
          onPress={handleSkip}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
        >
          <Text style={[styles.skipText, { color: theme.textSecondary }]}>Skip</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollViewRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {slides.map((slide) => (
          <View key={slide.id} style={[styles.slide, { width }]}>
            <SlideArtwork slide={slide} isDark={isDark} />
            <View style={styles.copyBlock}>
              <Text style={[styles.eyebrow, { color: theme.badgeText }]}>{slide.eyebrow}</Text>
              <Text style={[styles.title, { color: theme.text }]}>{slide.title}</Text>
              <Text style={[styles.description, { color: theme.textSecondary }]}>
                {slide.description}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.pagination}>
          {slides.map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                { backgroundColor: theme.borderStrong },
                index === currentIndex && [styles.activeDot, { backgroundColor: theme.primary }],
              ]}
            />
          ))}
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.86}
          style={[styles.button, { backgroundColor: theme.primary }]}
          onPress={handleNext}
        >
          <Text style={styles.buttonText}>
            {currentIndex === slides.length - 1 ? 'Get Started' : 'Continue'}
          </Text>
          <Ionicons
            name={currentIndex === slides.length - 1 ? 'checkmark-circle' : 'arrow-forward'}
            size={20}
            color="#FFFFFF"
          />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
  },
  stepPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  skipButton: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  skipText: {
    fontSize: 15,
    fontWeight: '600',
  },
  slide: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  artworkStage: {
    height: 260,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 28,
  },
  glowOrbTop: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    top: -60,
    right: -40,
    opacity: 0.42,
  },
  glowOrbBottom: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    bottom: -55,
    left: -30,
    backgroundColor: '#10B981',
    opacity: 0.18,
  },
  mockCard: {
    width: 214,
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 14,
  },
  mockPhotoFrame: {
    width: 104,
    height: 112,
    borderRadius: 16,
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cropCornerTL: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 12,
    height: 12,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: '#6366F1',
    borderTopLeftRadius: 3,
  },
  cropCornerTR: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 12,
    height: 12,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: '#6366F1',
    borderTopRightRadius: 3,
  },
  cropCornerBL: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    width: 12,
    height: 12,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: '#6366F1',
    borderBottomLeftRadius: 3,
  },
  cropCornerBR: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 12,
    height: 12,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: '#6366F1',
    borderBottomRightRadius: 3,
  },
  mockPdfStack: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  mockPdfBack: {
    position: 'absolute',
    width: 86,
    height: 100,
    borderRadius: 12,
    transform: [{ rotate: '-6deg' }, { translateX: -8 }],
  },
  mockPdfFront: {
    width: 90,
    height: 104,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    justifyContent: 'center',
    gap: 8,
  },
  mockPdfBar: {
    height: 6,
    borderRadius: 3,
  },
  mockShieldRing: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockShieldInner: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  mockBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  copyBlock: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginBottom: 10,
  },
  description: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 320,
  },
  footer: {
    paddingHorizontal: 22,
    paddingBottom: 18,
    paddingTop: 8,
    gap: 16,
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  activeDot: {
    width: 24,
  },
  button: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
