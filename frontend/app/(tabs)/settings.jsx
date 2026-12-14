import { usageEnabled, setUsageEnabled } from '../../src/services/analyticsService';
import { Switch } from 'react-native';
import { LanguagePicker, useLanguage } from '../../src/context/Language';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  Share,
  Animated,
  Easing,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useTheme } from '../../src/context/ThemeContext';
import { usePremium } from '../../src/context/PremiumContext';
import { useStorage, AUTO_DELETE_OPTIONS } from '../../src/context/StorageContext';
import { BACKEND_URL } from '../../src/config/api';
import { getRemoteConfig } from '../../src/services/api';
import {
  getTempAdFreeRemainingMinutes,
  showRewardedAd,
  subscribeAdState,
  hasRewardedAds, needsPrivacyOptions, openAdPrivacy,
} from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import { radius, spacing, shadows } from '../../src/theme';

const THEME_CHOICES = [
  { id: 'light', label: 'Light', icon: 'sunny-outline' },
  { id: 'dark', label: 'Dark', icon: 'moon-outline' },
  { id: 'system', label: 'Auto', icon: 'phone-portrait-outline' },
];

export default function SettingsScreen() {
  const [diagnostics,setDiagnostics]=useState(false);
  useEffect(()=>{usageEnabled().then(setDiagnostics).catch(()=>{});},[]);
  const { t } = useLanguage();
  const { theme, isDark, themeMode, setThemeMode } = useTheme();
  const { isPremium } = usePremium();
  const {
    autoDeletePolicy,
    setAutoDeletePolicy,
    storageStats,
    clearAllRecentFiles,
  } = useStorage();
  const router = useRouter();

  const [configData, setConfigData] = useState(null);
  const [adFreeMinutes, setAdFreeMinutes] = useState(0);
  const proShimmer = useRef(new Animated.Value(0)).current;

  const appVersion = Constants.expoConfig?.version || '1.0.0';

  const [privacy, setPrivacy] = useState(needsPrivacyOptions);
  const [video, setVideo] = useState(hasRewardedAds);
  const [watching, setWatching] = useState(false);
  const refreshAdPass = useCallback(async () => {
    setPrivacy(needsPrivacyOptions());
    setVideo(hasRewardedAds());
    const mins = await getTempAdFreeRemainingMinutes();
    setAdFreeMinutes(mins);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!BACKEND_URL) return;
        const c = await getRemoteConfig();
        if (active) setConfigData(c.data);
      } catch {}
    })();
    refreshAdPass();
    const unsub = subscribeAdState(() => {
      refreshAdPass();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [refreshAdPass]);

  useEffect(() => {
    if (!isPremium) {
      proShimmer.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(proShimmer, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(2400),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isPremium, proShimmer]);

  useFocusEffect(
    useCallback(() => {
      refreshAdPass();
    }, [refreshAdPass])
  );

  const handleWatchRewardedPass = async () => {
    setWatching(true);
    const res = await showRewardedAd();
    setWatching(false);
    if (res.rewarded) {
      await refreshAdPass();
      Alert.alert(
        'Ad-free studio unlocked',
        'Enjoy 60 minutes without ads, plus 600 DPI export access.'
      );
    } else if (res.unavailable) {
      Alert.alert(
        'Ad not ready yet',
        'No rewarded video ad is loaded right now. Try again in a moment or upgrade to FormFit Pro.'
      );
    }
  };

  const handleConfirmClearStorage = () => {
    if (!storageStats?.totalFiles) return;
    Alert.alert(
      'Clear saved exports',
      `Remove all ${storageStats.totalFiles} exported files (${storageStats.totalFormatted}) from FormFit? Downloads will stay on your phone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear all',
          style: 'destructive',
          onPress: async () => {
            await clearAllRecentFiles();
          },
        },
      ]
    );
  };

  const handleOpenUrl = async (url) => {
    try {
      if (!url?.startsWith('https://') && !(__DEV__ && url?.startsWith('http://'))) {
        Alert.alert('Link unavailable', 'This page is not configured in this build.');
        return;
      }
      if (url) {
        await Linking.openURL(url);
      }
    } catch {
      Alert.alert('Link error', 'Unable to open browser.');
    }
  };

  const handleShareApp = async () => {
    try {
      await Share.share({
        message:
          'FormFit — Prepare photos, signatures and PDFs offline. Word conversions use the internet.',
        title: 'FormFit App',
      });
    } catch {}
  };

  const handleRateReview = () => {
    Alert.alert(
      'Rate FormFit',
      'Enjoying FormFit? Rating the app helps keep on-device document tools updated.',
      [
        { text: 'Later', style: 'cancel' },
        {
          text: 'Open Play Store',
          onPress: () =>
            handleOpenUrl('https://play.google.com/store/apps/details?id=com.formfit.app'),
        },
      ]
    );
  };

  const rawPrivacy = configData?.legal?.privacyPolicyUrl;
  const rawTerms = configData?.legal?.termsUrl;
  const privacyUrl =
    rawPrivacy && !rawPrivacy.includes('formfit.app')
      ? rawPrivacy
      : `${BACKEND_URL}/privacy`;
  const termsUrl =
    rawTerms && !rawTerms.includes('formfit.app')
      ? rawTerms
      : `${BACKEND_URL}/terms`;

  const supportRows = [
    {
      title: 'Help & feedback',
      sub: 'Report issues or request exam presets',
      icon: 'chatbubble-ellipses-outline',
      color: '#2563EB',
      tint: '#E8F1FF',
      onPress: () => BACKEND_URL ? router.push('/feedback') : Alert.alert('Feedback is offline in this build'),
    },
    {
      title: 'Rate on Google Play',
      sub: 'Support independent development',
      icon: 'star-outline',
      color: '#D97706',
      tint: '#FEF3C7',
      onPress: handleRateReview,
    },
    {
      title: 'Share FormFit',
      sub: 'Send app link to friends & colleagues',
      icon: 'share-social-outline',
      color: '#0D9488',
      tint: '#E0F7F4',
      onPress: handleShareApp,
    },
    {
      title: 'Privacy policy',
      sub: 'On-device processing & AdMob details',
      icon: 'shield-checkmark-outline',
      color: '#059669',
      tint: '#E3F6EE',
      onPress: () => handleOpenUrl(privacyUrl),
    },
    {
      title: 'Terms of service',
      sub: 'App license & Pro subscription terms',
      icon: 'document-text-outline',
      color: '#5E35E8',
      tint: '#EFEAFF',
      onPress: () => handleOpenUrl(termsUrl),
    },
  ];

  const segmentedTrackBg = isDark ? theme.surfaceSubtle : '#ECEEF4';
  const segmentedActiveBg = isDark ? theme.surfaceElevated : '#FFFFFF';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title={t("settings")}
        subtitle="Preferences, privacy & account"
        showBack
        rightAction={
          isPremium ? (
            <TouchableOpacity
              onPress={() => router.push('/premium')}
              activeOpacity={0.85}
              style={styles.headerProPill}
            >
              <MaterialCommunityIcons name="crown" size={12} color="#FBBF24" />
              <Text style={styles.headerProPillText}>PRO</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Membership Card */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => router.push('/premium')}
          style={[
            styles.proHeroCard,
            {
              backgroundColor: isDark ? '#1B1635' : '#17132B',
              borderColor: isPremium
                ? 'rgba(245, 158, 11, 0.5)'
                : 'rgba(124, 92, 252, 0.35)',
            },
            shadows.elevated,
          ]}
        >
          {isPremium && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.heroShimmerBeam,
                {
                  transform: [
                    {
                      translateX: proShimmer.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-90, 360],
                      }),
                    },
                    { rotate: '18deg' },
                  ],
                },
              ]}
            />
          )}

          <View style={styles.proHeroLeft}>
            <View
              style={[
                styles.proHeroIcon,
                {
                  backgroundColor: isPremium
                    ? 'rgba(251, 191, 36, 0.16)'
                    : 'rgba(124, 92, 252, 0.25)',
                },
              ]}
            >
              <MaterialCommunityIcons
                name={isPremium ? 'crown' : 'creation'}
                size={22}
                color={isPremium ? '#FBBF24' : '#C4B5FD'}
              />
            </View>

            <View style={styles.proHeroTextCol}>
              <View style={styles.proTitleRow}>
                <Text style={styles.proHeroTitle}>
                  {isPremium ? 'FormFit Pro' : 'FormFit Pro'}
                </Text>
                <View
                  style={[
                    styles.statusTag,
                    {
                      backgroundColor: isPremium
                        ? 'rgba(16, 185, 129, 0.2)'
                        : 'rgba(251, 191, 36, 0.18)',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusTagText,
                      { color: isPremium ? '#34D399' : '#FBBF24' },
                    ]}
                  >
                    {isPremium ? 'Active' : 'Details'}
                  </Text>
                </View>
              </View>

              <Text style={styles.proHeroSub}>
                Ad-free with 600 DPI export
              </Text>
            </View>
          </View>

          <View style={styles.proHeroActionPill}>
            <Text style={styles.proHeroActionText}>
              {isPremium ? 'Perks' : 'Info'}
            </Text>
            <Ionicons name="arrow-forward" size={13} color="#17132B" />
          </View>
        </TouchableOpacity>

        {privacy && (
          <TouchableOpacity accessibilityRole="button" style={{ paddingVertical: 16 }}
            onPress={async () => {
              if (!(await openAdPrivacy())) Alert.alert('Privacy options unavailable', 'Please try again later.');
            }}>
            <Text style={{ color: theme.primary, fontWeight: '700' }}>Manage ad privacy choices</Text>
          </TouchableOpacity>
        )}
        {!isPremium && (video || adFreeMinutes > 0) && (
          <TouchableOpacity
            activeOpacity={0.86}
            disabled={watching || adFreeMinutes > 0} onPress={handleWatchRewardedPass}
            style={[
              styles.rewardStrip,
              {
                backgroundColor: theme.surface,
                borderColor: theme.cardBorder,
              },
              shadows.card,
            ]}
          >
            <View
              style={[
                styles.squircleIcon,
                {
                  backgroundColor: isDark
                    ? theme.surfaceSubtle
                    : adFreeMinutes > 0
                    ? '#E3F6EE'
                    : '#EFEAFF',
                },
              ]}
            >
              <Ionicons
                name={adFreeMinutes > 0 ? 'time-outline' : 'play-circle-outline'}
                size={20}
                color={adFreeMinutes > 0 ? theme.success : theme.primary}
              />
            </View>
            <View style={styles.rowTextCol}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>
                {adFreeMinutes > 0
                  ? `Ad-free pass active (${adFreeMinutes}m left)`
                  : '1-hour ad-free pass'}
              </Text>
              <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
                {adFreeMinutes > 0
                  ? 'Ads paused & 600 DPI unlocked'
                  : 'Watch a video for 1 hour without ads and 600 DPI this session'}
              </Text>
            </View>
            <View style={[styles.softCtaPill, { backgroundColor: theme.badgeBg }]}>
              <Text style={[styles.softCtaText, { color: theme.primary }]}>
                {adFreeMinutes > 0 ? 'Active' : watching ? 'Loading…' : 'Watch'}
              </Text>
            </View>
          </TouchableOpacity>
        )}

        <Text style={{color:theme.text,fontSize:17,fontWeight:'700'}}>Language · ভাষা · भाषा</Text>
        <LanguagePicker />
        {!!BACKEND_URL && <View style={{flexDirection:'row',alignItems:'center',paddingVertical:12,gap:10}}>
          <Text style={{flex:1,color:theme.text}}>Share optional diagnostics (tool, export, ad and error events, OS and app version). No file names or documents.</Text>
          <Switch accessibilityLabel="Share diagnostics" value={diagnostics} onValueChange={async next=>{
            try {await setUsageEnabled(next);setDiagnostics(next);}catch{Alert.alert('Preference could not be saved');}
          }}/>
        </View>}
        <Text style={{color:theme.textSecondary,marginBottom:18}}>Navigation and form checks · Other tools use English</Text>
        {/* Privacy & Storage */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Privacy & storage
        </Text>
        <View
          style={[
            styles.cardSheet,
            { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            shadows.card,
          ]}
        >
          {/* On-device storage summary */}
          <View style={styles.blockPad}>
            <View style={styles.storageTopRow}>
              <View
                style={[
                  styles.squircleIcon,
                  { backgroundColor: isDark ? theme.surfaceSubtle : '#E3F6EE' },
                ]}
              >
                <Ionicons name="shield-checkmark" size={19} color="#059669" />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  On-device exports
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
                  {storageStats.totalFiles}{' '}
                  {storageStats.totalFiles === 1 ? 'file' : 'files'} stored ·{' '}
                  {storageStats.totalFormatted}
                </Text>
              </View>

              <View style={styles.storageActions}>
                <TouchableOpacity
                  onPress={() => router.push('/(tabs)/files')}
                  activeOpacity={0.8}
                  style={[styles.miniPillBtn, { backgroundColor: theme.badgeBg }]}
                >
                  <Text style={[styles.miniPillText, { color: theme.primary }]}>
                    Open
                  </Text>
                </TouchableOpacity>

                {storageStats.totalFiles > 0 && (
                  <TouchableOpacity
                    onPress={handleConfirmClearStorage}
                    activeOpacity={0.8}
                    style={[
                      styles.miniIconBtn,
                      { backgroundColor: theme.dangerBg },
                    ]}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={15}
                      color={theme.danger}
                    />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <View
              style={[
                styles.localNoteStrip,
                { backgroundColor: isDark ? theme.surfaceSubtle : '#F4FBF7' },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={13}
                color={theme.success}
              />
              <Text style={[styles.localNoteText, { color: theme.textSecondary }]}>
                Manage copies in Downloads separately in your phone’s files.
              </Text>
            </View>
          </View>

          <View style={[styles.hairline, { backgroundColor: theme.border }]} />

          {/* Auto-delete selector */}
          <View style={styles.blockPad}>
            <View style={styles.blockHeaderRow}>
              <View
                style={[
                  styles.squircleIcon,
                  { backgroundColor: isDark ? theme.surfaceSubtle : '#FFF0E5' },
                ]}
              >
                <Ionicons name="timer-outline" size={19} color="#EA580C" />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  Auto-delete recent exports
                </Text>
                <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
                  Only removes app copies. Downloads stay on your phone.
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.segmentedTrack,
                { backgroundColor: segmentedTrackBg },
              ]}
            >
              {AUTO_DELETE_OPTIONS.map((opt) => {
                const active = autoDeletePolicy === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setAutoDeletePolicy(opt.id)}
                    activeOpacity={0.82}
                    style={[
                      styles.segmentItem,
                      active && [
                        styles.segmentItemActive,
                        { backgroundColor: segmentedActiveBg },
                        shadows.subtle,
                      ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentLabel,
                        {
                          color: active ? theme.text : theme.textSecondary,
                          fontWeight: active ? '700' : '600',
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        {/* Appearance & Presets */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Appearance & tools
        </Text>
        <View
          style={[
            styles.cardSheet,
            { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            shadows.card,
          ]}
        >
          <View style={styles.blockPad}>
            <View style={styles.blockHeaderRow}>
              <View
                style={[
                  styles.squircleIcon,
                  { backgroundColor: isDark ? theme.surfaceSubtle : '#EFEAFF' },
                ]}
              >
                <Ionicons
                  name={isDark ? 'moon' : 'sunny'}
                  size={18}
                  color={theme.primary}
                />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Theme</Text>
                <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
                  {themeMode === 'system'
                    ? `Matches system (${isDark ? 'Dark' : 'Light'})`
                    : isDark
                    ? 'Dark surface palette'
                    : 'Crisp light palette'}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.segmentedTrack,
                { backgroundColor: segmentedTrackBg },
              ]}
            >
              {THEME_CHOICES.map((opt) => {
                const active = themeMode === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setThemeMode(opt.id)}
                    activeOpacity={0.82}
                    style={[
                      styles.segmentItem,
                      active && [
                        styles.segmentItemActive,
                        { backgroundColor: segmentedActiveBg },
                        shadows.subtle,
                      ],
                    ]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={14}
                      color={active ? theme.primary : theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.segmentLabel,
                        {
                          color: active ? theme.text : theme.textSecondary,
                          fontWeight: active ? '700' : '600',
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={[styles.insetDivider, { backgroundColor: theme.border }]} />

          <TouchableOpacity
            activeOpacity={0.78}
            onPress={() => router.push('/studio/presets')}
            style={styles.listRow}
          >
            <View
              style={[
                styles.squircleIcon,
                { backgroundColor: isDark ? theme.surfaceSubtle : '#FEF3C7' },
              ]}
            >
              <Ionicons name="bookmarks-outline" size={18} color="#D97706" />
            </View>
            <View style={styles.rowTextCol}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>
                Exam & portal presets
              </Text>
              <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
                UPSC, SSC, Passport & custom dimensions
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Support & Legal */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Support & legal
        </Text>
        <View
          style={[
            styles.cardSheet,
            { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            shadows.card,
          ]}
        >
          {supportRows.map((item, idx) => (
            <View key={item.title}>
              <TouchableOpacity
                activeOpacity={0.78}
                onPress={item.onPress}
                style={styles.listRow}
              >
                <View
                  style={[
                    styles.squircleIcon,
                    { backgroundColor: isDark ? theme.surfaceSubtle : item.tint },
                  ]}
                >
                  <Ionicons name={item.icon} size={18} color={item.color} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={[styles.rowTitle, { color: theme.text }]}>
                    {item.title}
                  </Text>
                  <Text
                    style={[styles.rowSubtitle, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.sub}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
              </TouchableOpacity>
              {idx < supportRows.length - 1 && (
                <View
                  style={[styles.insetDivider, { backgroundColor: theme.border }]}
                />
              )}
            </View>
          ))}
        </View>

        <View style={styles.footerBox}>
          <Text style={[styles.footerTitle, { color: theme.textSecondary }]}>
            FormFit · v{appVersion}
          </Text>
          <Text style={[styles.footerSub, { color: theme.textMuted }]}>
            Word conversions require an upload
          </Text>
        </View>
      </ScrollView>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerProPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#17132B',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  headerProPillText: {
    color: '#FBBF24',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  scrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: 10,
    paddingBottom: 28,
  },
  proHeroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  heroShimmerBeam: {
    position: 'absolute',
    top: -25,
    bottom: -25,
    width: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  proHeroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  proHeroIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proHeroTextCol: {
    flex: 1,
    marginLeft: 12,
  },
  proTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  proHeroTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  statusTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusTagText: {
    fontSize: 10,
    fontWeight: '800',
  },
  proHeroSub: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
  },
  proHeroActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  proHeroActionText: {
    color: '#17132B',
    fontSize: 12,
    fontWeight: '800',
  },
  rewardStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 18,
  },
  softCtaPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  softCtaText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 9,
    marginTop: 4,
    paddingHorizontal: 2,
  },
  cardSheet: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 20,
  },
  blockPad: {
    padding: 14,
  },
  storageTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  storageActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniPillBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  miniPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  miniIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  localNoteStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
  },
  localNoteText: {
    fontSize: 11.5,
    fontWeight: '500',
    flex: 1,
  },
  hairline: {
    height: 1,
    width: '100%',
  },
  blockHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 9,
  },
  segmentItemActive: {
    borderRadius: 9,
  },
  segmentLabel: {
    fontSize: 12.5,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  squircleIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextCol: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  rowSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  insetDivider: {
    height: 1,
    marginLeft: 64,
  },
  footerBox: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  footerTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  footerSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
});
