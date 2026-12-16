import Motion, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { published, rateApp } from '../../src/services/support';
import { useLanguage } from '../../src/context/Language';
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  RefreshControl,
  useWindowDimensions,
  Alert,
  Modal,
  TextInput,
  Animated,
  Easing,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import {
  useStorage,
  getReadableExportTitle,
  AUTO_DELETE_OPTIONS,
} from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import { BACKEND_URL } from '../../src/config/api';
import { shareFile } from '../../src/utils/fileUtils';
import BannerAdView from '../../src/components/ads/BannerAdView';
import { shadows } from '../../src/theme';

const reveal = FadeInDown.duration(220).reduceMotion(ReduceMotion.System);
const TARGETS = [20, 50, 100, 200];

const ALL_SEARCHABLE_TOOLS = [
  {id:'toolbox',title:'Document tools',subtitle:'Scan, OCR and more',route:'/studio/toolbox',
    icon:'scan-outline',iconColor:'#126650',keywords:'password protect lock sign signature pdf scan ocr watermark aadhaar id mask batch background remove'},

  {
    id: 'passport',
    title: 'Passport and ID studio',
    subtitle: 'Consular crop & print sheet',
    route: '/studio/passport',
    icon: 'person-circle-outline',
    iconColor: '#4338CA',
    bgTint: '#EFEAFF',
    keywords: 'passport visa id photo sheet print 4x6 a4 50 kb',
  },
  {
    id: 'photo-resize',
    title: 'Photo resize',
    subtitle: 'Resize, crop & set DPI',
    route: '/(tabs)/photo',
    icon: 'crop-outline',
    iconColor: '#4338CA',
    bgTint: '#EFEAFF',
    keywords: 'resize photo dpi crop mm cm inch passport 50 kb',
  },
  {
    id: 'signature',
    title: 'Signature',
    subtitle: 'Clean up a signature',
    route: '/studio/signature',
    iconPack: 'mci',
    icon: 'draw-pen',
    iconColor: '#0891B2',
    bgTint: '#E0F7FA',
    keywords: 'signature sign clean ink portal 140x60',
  },
  {
    id: 'presets',
    title: 'Exam presets',
    subtitle: 'SSC, IBPS and RRB forms',
    route: '/studio/presets',
    icon: 'bookmarks-outline',
    iconColor: '#D97706',
    bgTint: '#FEF3C7',
    keywords: 'exam preset ssc cgl chsl upsc wbpsc jee neet certificate banking ibps rrb railway visa passport 50 kb',
  },
  {
    id: 'compress',
    title: 'Compress KB',
    subtitle: 'Set a photo size limit',
    route: '/studio/compressor',
    icon: 'contract-outline',
    iconColor: '#059669',
    bgTint: '#E3F6EE',
    keywords: 'compress kb size 20 kb 50 kb 100 kb 200 kb reduce file size',
  },
  {
    id: 'pdf-to-docx',
    title: 'PDF to Word',
    subtitle: 'Online · DOCX',
    route: '/studio/pdf-to-docx',
    icon: 'swap-horizontal',
    iconColor: '#2563EB',
    bgTint: '#E8F1FF',
    keywords: 'pdf to word docx convert editable document',
  },
  {
    id: 'docx-to-pdf',
    title: 'Word to PDF',
    subtitle: 'Online · PDF',
    route: '/studio/docx-to-pdf',
    icon: 'document-text',
    iconColor: '#EA580C',
    bgTint: '#FFF0E5',
    keywords: 'word docx doc to pdf convert',
  },
  {
    id: 'img-to-pdf',
    title: 'Images to PDF',
    subtitle: 'Turn photos into PDF',
    route: '/(tabs)/pdf',
    icon: 'images',
    iconColor: '#E11D48',
    bgTint: '#FFE4E8',
    keywords: 'image photo to pdf scan document',
  },
  {
    id: 'pdf-merge',
    title: 'Merge PDFs',
    subtitle: 'Combine multiple PDFs',
    route: '/studio/pdf-merge',
    icon: 'layers',
    iconColor: '#4F46E5',
    bgTint: '#E8EAFF',
    keywords: 'merge combine join pdf pages',
  },
  {
    id: 'pdf-split',
    title: 'Split PDF',
    subtitle: 'Extract or remove pages',
    route: '/studio/pdf-split',
    icon: 'cut-outline',
    iconColor: '#0D9488',
    bgTint: '#E0F7F4',
    keywords: 'split extract pages remove pdf range',
  },
  {
    id: 'pdf-to-jpg',
    title: 'PDF to JPG',
    subtitle: 'Save pages as JPG or ZIP',
    route: '/studio/pdf-to-images?format=jpg&title=PDF%20to%20JPG',
    icon: 'image-outline',
    iconColor: '#7C3AED',
    bgTint: '#F3E8FF',
    keywords: 'pdf to jpg jpeg pages convert zip',
  },
  {
    id: 'pdf-to-images',
    title: 'PDF to images',
    subtitle: 'Export PNG or JPG pages',
    route: '/studio/pdf-to-images?format=png&title=PDF%20to%20images',
    icon: 'albums-outline',
    iconColor: '#0284C7',
    bgTint: '#E0F2FE',
    keywords: 'pdf to images png jpg zip extract pages',
  },
  {
    id: 'pdf-compress',
    title: 'Compress PDF',
    subtitle: 'Shrink PDF on device',
    route: '/studio/pdf-compress',
    icon: 'contract-outline',
    iconColor: '#059669',
    bgTint: '#E3F6EE',
    keywords: 'compress pdf reduce size mb kb',
  },
];

const isOnline = tool => ['pdf-to-docx', 'docx-to-pdf'].includes(tool.id);
const tapHaptic = () => {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)?.catch?.(() => {});
  } catch {}
};
const getToolIconBg = (item, isDark) => (isDark ? `${item.iconColor}26` : item.bgTint);
const availableTools = ALL_SEARCHABLE_TOOLS.filter(tool => BACKEND_URL || !isOnline(tool));
const photoTools = ['presets', 'photo-resize', 'passport', 'signature', 'compress', 'img-to-pdf']
  .map(id => availableTools.find(tool => tool.id === id)).filter(Boolean);
const pdfTools = ['pdf-compress', 'pdf-merge', 'pdf-split', 'pdf-to-images', 'pdf-to-docx', 'docx-to-pdf']
  .map(id => availableTools.find(tool => tool.id === id)).filter(Boolean);

export default function HomeScreen() {
  const { t } = useLanguage();
  const { theme, isDark } = useTheme();
  const {
    recentFiles,
    refreshRecentFiles,
    removeRecentFile,
    autoDeletePolicy,
  } = useStorage();
  const { isPremium } = usePremium();
  const router = useRouter();

  const [showRating, setShowRating] = useState(false);
  useEffect(() => {
    if (published) AsyncStorage.getItem('docsahayak.rating.dismissed')
      .then(value => setShowRating(!value)).catch(() => {});
  }, []);
  function dismissRating() {
    setShowRating(false);
    AsyncStorage.setItem('docsahayak.rating.dismissed', 'yes').catch(() => {});
  }
  const [refreshing, setRefreshing] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const singleColumn = width < 350 || fontScale > 1.2;
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFileAction, setSelectedFileAction] = useState(null);
  const [previewImageItem, setPreviewImageItem] = useState(null);
  const [showProSheet, setShowProSheet] = useState(false);

  const proShimmer = useRef(new Animated.Value(0)).current;
  const proAura = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isPremium) {
      proShimmer.setValue(0);
      proAura.setValue(0);
      return;
    }

    const shimmerLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(proShimmer, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(2500),
      ])
    );

    const auraLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(proAura, {
          toValue: 1,
          duration: 1700,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(proAura, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
        Animated.delay(900),
      ])
    );

    shimmerLoop.start();
    auraLoop.start();

    return () => {
      shimmerLoop.stop();
      auraLoop.stop();
    };
  }, [isPremium, proShimmer, proAura]);

  useFocusEffect(
    useCallback(() => {
      refreshRecentFiles?.();
    }, [refreshRecentFiles])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try { await refreshRecentFiles?.(); } finally { setRefreshing(false); }
  };

  const normalizedSearch = searchQuery.trim().toLowerCase().replace(/(\d)kb/g, '$1 kb');
  const toolIndex = useMemo(() => availableTools.map(tool => ({
    tool,
    text: [t(tool.id), tool.title, tool.subtitle, tool.keywords].join(' ').toLowerCase(),
  })), [t]);
  const searchResults = useMemo(() => {
    if (!normalizedSearch) return [];
    const words = normalizedSearch.split(/\s+/);
    return toolIndex.filter(({ text }) => words.every(word => text.includes(word))).map(row => row.tool);
  }, [normalizedSearch, toolIndex]);

  const continueRecentFiles = useMemo(() => {
    if (!normalizedSearch) return recentFiles.slice(0, 6);
    const matches = [];
    for (const file of recentFiles) {
      const name = [file.fileName, getReadableExportTitle(file)].join(' ').toLowerCase();
      if (name.includes(normalizedSearch)) matches.push(file);
      if (matches.length === 6) break;
    }
    return matches;
  }, [recentFiles, normalizedSearch]);

  const isImageFormat = (fmt) => {
    const f = (fmt || '').toLowerCase();
    return f === 'jpg' || f === 'jpeg' || f === 'png' || f === 'webp';
  };

  const handleOpenFile = async (item) => {
    if (!item?.uri) return;
    const fmt = (item.format || '').toLowerCase();
    if (fmt === 'pdf' || fmt === 'docx' || fmt === 'doc') {
      router.push({
        pathname: '/studio/pdf-viewer',
        params: { uri: item.uri, name: getReadableExportTitle(item) },
      });
    } else if (isImageFormat(fmt)) {
      setPreviewImageItem(item);
    } else {
      await handleShare(item);
    }
  };

  const handleOpenDeviceFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/msword',
          '*/*',
        ],
        copyToCacheDirectory: true,
      });

      if (!res.canceled && res.assets && res.assets.length > 0) {
        const picked = res.assets[0];
        router.push({
          pathname: '/studio/pdf-viewer',
          params: {
            uri: picked.uri,
            name: picked.name || 'Document',
          },
        });
      }
    } catch (err) {
      Alert.alert('Could not open file', err?.message || 'Unable to pick document.');
    }
  };

  const handleShare = async (item) => {
    try {
      const mime =
        item.format === 'pdf'
          ? 'application/pdf'
          : item.format === 'docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'image/jpeg';
      await shareFile(item.uri, mime, `Share ${getReadableExportTitle(item)}`);
    } catch (err) {
      console.warn('Share error:', err.message);
    }
  };

  const handleDeleteFile = (item) => {
    Alert.alert(
      'Delete document',
      `Delete "${getReadableExportTitle(item)}" from DocSahayak? Downloads will stay on your phone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await removeRecentFile(item.id);
            setSelectedFileAction(null);
          },
        },
      ]
    );
  };

  const retentionLabel =
    AUTO_DELETE_OPTIONS.find((o) => o.id === autoDeletePolicy)?.label || 'Off';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      {/* ================================================================= */}
      {/* 1. HEADER + SEARCH BAR + SUGGESTION CHIPS */}
      {/* ================================================================= */}
      <View style={[styles.stickyHeader, { backgroundColor: theme.background }]}>
        <View style={styles.headerRow}>
          <View style={styles.brandTitleRow}>
            <View
              style={[
                styles.brandLogoMark,
                { backgroundColor: isPremium ? '#171541' : theme.primary },
                isPremium && styles.brandLogoMarkPro,
              ]}
            >
              <Image source={require('../../assets/icon.png')} style={{ width: 32, height: 32, borderRadius: 10 }} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72} style={[styles.brandTitle, { color: theme.text }]}>DocSahayak</Text>
            {isPremium && (
              <TouchableOpacity
                onPress={() => setShowProSheet(true)}
                activeOpacity={0.85}
                style={styles.inlineProTag}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.proShimmerBeam,
                    {
                      transform: [
                        {
                          translateX: proShimmer.interpolate({
                            inputRange: [0, 1],
                            outputRange: [-28, 66],
                          }),
                        },
                        { rotate: '22deg' },
                      ],
                    },
                  ]}
                />
                <MaterialCommunityIcons name="crown" size={11} color="#FBBF24" />
                <Text style={styles.inlineProTagText}>PRO</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.headerRightActions}>
            {!isPremium && (
              <TouchableOpacity
                onPress={() => setShowProSheet(true)}
                style={[styles.headerProBtn, { backgroundColor: '#171541' }, shadows.subtle]}
                activeOpacity={0.82}
              >
                <Ionicons name="sparkles" size={11} color="#FBBF24" />
                <Text style={styles.headerProBtnText}>PRO</Text>
              </TouchableOpacity>
            )}

            <View style={styles.avatarWrap}>
              {isPremium && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.avatarProAura,
                    {
                      transform: [
                        {
                          scale: proAura.interpolate({
                            inputRange: [0, 1],
                            outputRange: [1, 1.28],
                          }),
                        },
                      ],
                      opacity: proAura.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.5, 0],
                      }),
                    },
                  ]}
                />
              )}
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/settings')}
                style={[
                  styles.headerAvatarBtn,
                  { backgroundColor: isPremium ? '#171541' : theme.surface },
                  isPremium && styles.headerAvatarBtnPro,
                  shadows.subtle,
                ]}
                activeOpacity={0.78}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Ionicons
                  name={isPremium ? 'person' : 'person-outline'}
                  size={17}
                  color={isPremium ? '#FBBF24' : theme.text}
                />
                {isPremium && (
                  <View style={styles.avatarCrownDot}>
                    <Ionicons name="sparkles" size={8} color="#171541" />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Search bar */}
        <View style={[styles.searchBar, { backgroundColor: theme.surface, borderColor: searchFocused ? theme.primary : theme.cardBorder }, shadows.subtle]}>
          <Ionicons name="search-outline" size={18} color={theme.primary} />
          <TextInput
            accessibilityLabel={t('search')}
            autoCorrect={false}
            autoCapitalize="none"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onChangeText={setSearchQuery}
            placeholder={t("search")}
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity accessibilityLabel="Clear search" accessibilityRole="button" onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={17} color={theme.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.privacyActionRow}>
          <View style={styles.privacyInlineBadge}>
            <Ionicons name="shield-checkmark-outline" size={12} color={theme.success} />
            <Text style={[styles.privacyInlineText, { flexShrink: 1, color: theme.textSecondary }]}>
              {BACKEND_URL ? 'Word conversions upload files' : 'Offline PDF and photo tools'}
            </Text>
          </View>

          <TouchableOpacity
            onPress={handleOpenDeviceFile}
            activeOpacity={0.82}
            style={[styles.openFileBtn, { backgroundColor: theme.badgeBg }]}
          >
            <Ionicons name="folder-open-outline" size={13} color={theme.primary} />
            <Text style={[styles.openFileBtnText, { color: theme.primary }]}>Open file</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {normalizedSearch ? (
          /* Search tools and recent exports */
          <>
            <View style={{ marginBottom: 18 }}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('matching')}</Text>
              {searchResults.length === 0 ? (
                <View
                  style={[
                    styles.sheetBlock,
                    { backgroundColor: theme.surface, borderColor: theme.cardBorder },
                    shadows.card,
                  ]}
                >
                  <View style={styles.emptyInner}>
                    <Ionicons name="search-outline" size={24} color={theme.textMuted} />
                    <Text style={[styles.emptyTitle, { color: theme.text }]}>{t('noMatch')}</Text>
                    <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                      Try "Passport", "50 KB", or "Signature".
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={{ gap: 8, marginBottom: 18 }}>
                  {searchResults.map(tool => {
                    const Icon = tool.iconPack === 'mci' ? MaterialCommunityIcons : Ionicons;
                    return (
                      <TouchableOpacity accessibilityRole="button" key={tool.id}
                        onPress={() => { tapHaptic(); router.push(tool.route); }}
                        style={[styles.resultRow, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}>
                        <View style={[styles.bentoCircleIcon, { backgroundColor: getToolIconBg(tool, isDark) || theme.badgeBg }]}>
                          <Icon name={tool.icon} size={21} color={tool.iconColor} />
                        </View>
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>{t(tool.id)}</Text>
                          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{tool.subtitle}</Text>
                        </View>
                        <Ionicons name={isOnline(tool) ? 'cloud-upload-outline' : 'chevron-forward'}
                          color={theme.textSecondary} size={18} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        ) : (
          <>
            <View style={[styles.quickPanel, shadows.elevated]}>
              <View pointerEvents="none" style={styles.quickGlowTop} />
              <View pointerEvents="none" style={styles.quickGlowBottom} />
              <View style={styles.quickHeading}>
                <View style={styles.quickIconBadge}>
                  <Ionicons name="resize-outline" size={19} color="#B9F5DD" />
                </View>
                <Text style={styles.quickTitle}>{t("fit")}</Text>
              </View>
              <Text style={styles.quickHint}>{t("hint")}</Text>
              <View style={styles.quickRow}>
                {TARGETS.map(kb => (
                  <TouchableOpacity key={kb} accessibilityRole="button"
                    activeOpacity={0.82}
                    accessibilityLabel={`Compress photo to at most ${kb} kilobytes`}
                    onPress={() => { tapHaptic(); router.push({ pathname: '/studio/compressor', params: { kb: String(kb) } }); }}
                    style={styles.quickButton}>
                    <Text style={styles.quickLabel}>{kb} KB</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            {['photoTools', 'pdfTools'].map(group => (
              <Motion.View key={group} entering={reveal}>
                <View style={styles.groupHeading}>
                  <View style={[styles.groupAccent, { backgroundColor: group === 'photoTools' ? theme.primary : theme.success }]} />
                  <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.3, flex: 1 }}>{t(group)}</Text>
                </View>
                <View style={styles.boxGrid}>
                  {(group === 'photoTools' ? photoTools : pdfTools).map(item => (
                    <TouchableOpacity key={item.id} accessibilityRole="button" activeOpacity={0.8}
                      onPress={() => { tapHaptic(); router.push(item.route); }}
                      style={[styles.gridToolBox, singleColumn && { width: '100%' }, { backgroundColor: theme.surface, borderColor: theme.cardBorder,
                        flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 11, paddingVertical: 11, minHeight: 70 }, shadows.subtle]}>
                      <View style={[styles.bentoCircleIcon, { backgroundColor: getToolIconBg(item, isDark) }]}>
                        {item.iconPack === 'mci' ? <MaterialCommunityIcons name={item.icon} size={19} color={isDark ? theme.text : item.iconColor} />
                          : <Ionicons name={item.icon} size={19} color={isDark ? theme.text : item.iconColor} />}
                      </View>
                      <View style={styles.gridToolTextCol}>
                        <Text style={{ fontWeight: '700', color: theme.text, fontSize: 13.5, lineHeight: 18 }}>
                          {t(item.id)}
                        </Text>
                        {isOnline(item) && (
                          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', marginTop: 3 }}>
                            <Ionicons name="cloud-upload-outline" size={13} color={theme.textSecondary} />
                            <Text style={{ color: theme.textSecondary, fontSize: 11.5, fontWeight: '600' }}>Upload</Text>
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </Motion.View>
            ))}
            <TouchableOpacity accessibilityRole="button" activeOpacity={0.84}
              onPress={() => { tapHaptic(); router.push('/studio/toolbox'); }}
              style={[styles.toolboxBanner, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}>
              <View style={[styles.bentoCircleIcon, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : '#E3F6EE' }]}>
                <Ionicons name="scan-outline" color={isDark ? '#34D399' : '#126650'} size={21} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 15.5, color: theme.text }}>{t('tools')}</Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12.5, marginTop: 2 }}>{t('toolHint')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </>
        )}

        {/* ================================================================= */}
        {showRating && !normalizedSearch && recentFiles.length >= 5 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingBottom: 14 }}>
            <TouchableOpacity accessibilityRole="button" style={{ flex: 1, paddingVertical: 12 }}
              onPress={() => { dismissRating(); rateApp(); }}>
              <Text style={{ color: theme.badgeText, fontWeight: '700' }}>{t('rate')}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityLabel={t('cancel')} onPress={dismissRating} style={{ padding: 12 }}>
              <Ionicons name="close" size={21} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
        )}
        {/* ================================================================= */}
        <View style={styles.continueSection}>
          <View style={styles.recentHeaderRow}>
            <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>
              {t('recent')}
            </Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/files')} activeOpacity={0.7}>
              <Text style={[styles.viewAllText, { color: theme.primary }]}>{t('viewAll')}</Text>
            </TouchableOpacity>
          </View>

          {continueRecentFiles.length === 0 ? (
            <TouchableOpacity
              onPress={() => router.push('/(tabs)/settings')}
              activeOpacity={0.85}
              style={[
                styles.continueEmptyBox,
                { backgroundColor: theme.surface, borderColor: theme.cardBorder },
                shadows.subtle,
              ]}
            >
              <Ionicons name="time-outline" size={18} color={theme.textMuted} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.continueEmptyTitle, { color: theme.text }]}>
                  {normalizedSearch ? 'No matching recent exports' : 'No recent exports yet'}
                </Text>
                <Text style={[styles.continueEmptySub, { color: theme.textSecondary }]}>
                  Auto-delete: {retentionLabel} · Tap to configure retention
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
            </TouchableOpacity>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recentCarousel}
            >
              {continueRecentFiles.map((item) => {
                const isImg = isImageFormat(item.format);
                const isPdf = item.format === 'pdf';
                const isDocx = item.format === 'docx';
                const docBg = isPdf
                  ? isDark
                    ? 'rgba(225,29,72,0.16)'
                    : '#FFF0F3'
                  : isDocx
                  ? isDark
                    ? 'rgba(37,99,235,0.16)'
                    : '#ECF3FF'
                  : theme.surfaceSubtle;
                const docAccent = isPdf ? '#E11D48' : isDocx ? '#2563EB' : theme.primary;

                return (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={0.85}
                    onPress={() => handleOpenFile(item)}
                    style={[
                      styles.recentVisualCard,
                      { backgroundColor: theme.surface, borderColor: theme.cardBorder },
                      shadows.card,
                    ]}
                  >
                    <View style={[styles.recentPreviewStage, { backgroundColor: docBg }]}>
                      {isImg ? (
                        <Image
                          source={{ uri: item.uri }}
                          style={styles.recentPreviewImg}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={[styles.miniDocSheet, { backgroundColor: isDark ? '#1E2130' : '#FFFFFF' }]}>
                          <View style={[styles.miniDocLine, { width: '72%', backgroundColor: docAccent }]} />
                          <View style={[styles.miniDocLine, { width: '90%', backgroundColor: isDark ? '#3B4158' : '#CBD5E1' }]} />
                          <View style={[styles.miniDocLine, { width: '58%', backgroundColor: isDark ? '#3B4158' : '#CBD5E1' }]} />
                        </View>
                      )}

                      {!!item.format && (
                        <View style={styles.recentFormatPill}>
                          <Text style={styles.recentFormatText}>{item.format.toUpperCase()}</Text>
                        </View>
                      )}

                      <TouchableOpacity
                        onPress={() => setSelectedFileAction(item)}
                        style={[styles.recentMoreOverlay, { backgroundColor: isDark ? 'rgba(22, 24, 34, 0.88)' : 'rgba(255,255,255,0.88)' }]}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="ellipsis-horizontal" size={14} color={isDark ? '#F9FAFB' : '#111827'} />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.recentCardMeta}>
                      <Text style={[styles.recentCardTitle, { color: theme.text }]} numberOfLines={1}>
                        {getReadableExportTitle(item)}
                      </Text>
                      <Text style={[styles.recentCardSub, { color: theme.textSecondary }]} numberOfLines={1}>
                        {item.sizeFormatted || 'Saved'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>
      </ScrollView>

      {/* ================================================================= */}
      {/* PRO BADGE EXPLANATION SHEET */}
      {/* ================================================================= */}
      {showProSheet && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setShowProSheet(false)}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setShowProSheet(false)}
          >
            <View style={[styles.sheetContainer, { backgroundColor: theme.surface }]}>
              <View style={styles.sheetHandle} />

              <Text style={[styles.infoModalTitle, { color: theme.text }]}>
                {isPremium ? 'DocSahayak Pro active' : 'What DocSahayak Pro includes'}
              </Text>
              <Text style={[styles.infoModalDesc, { color: theme.textSecondary }]}>
                Ad-free workspace and 600 DPI photo export.
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setShowProSheet(false);
                  router.push('/premium');
                }}
                style={[styles.infoModalPrimaryBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={styles.infoModalPrimaryBtnText}>
                  {isPremium ? 'View membership' : 'About Pro'}
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      )}

      {/* ================================================================= */}
      {/* FILE ACTION SHEET (MODAL) */}
      {/* ================================================================= */}
      {selectedFileAction && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setSelectedFileAction(null)}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setSelectedFileAction(null)}
          >
            <View style={[styles.sheetContainer, { backgroundColor: theme.surface }]}>
              <View style={styles.sheetHandle} />

              <View style={styles.sheetHeader}>
                <Text style={[styles.sheetTitle, { color: theme.text }]} numberOfLines={1}>
                  {getReadableExportTitle(selectedFileAction)}
                </Text>
                <Text style={[styles.sheetSubtitle, { color: theme.textSecondary }]}>
                  {selectedFileAction.sizeFormatted} · {selectedFileAction.format?.toUpperCase()}
                </Text>
              </View>

              <View style={[styles.sheetDivider, { backgroundColor: theme.border }]} />

              {selectedFileAction.format === 'pdf' && (
                <TouchableOpacity
                  style={styles.sheetActionRow}
                  onPress={() => {
                    const item = selectedFileAction;
                    setSelectedFileAction(null);
                    handleOpenFile(item);
                  }}
                >
                  <View style={[styles.sheetActionIconBox, { backgroundColor: theme.badgeBg }]}>
                    <Ionicons name="eye-outline" size={18} color={theme.primary} />
                  </View>
                  <View style={styles.sheetActionTextCol}>
                    <Text style={[styles.sheetActionLabel, { color: theme.text }]}>View PDF</Text>
                    <Text style={[styles.sheetActionDesc, { color: theme.textSecondary }]}>
                      Open in built-in PDF viewer
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.sheetActionRow}
                onPress={() => {
                  const item = selectedFileAction;
                  setSelectedFileAction(null);
                  handleShare(item);
                }}
              >
                <View style={[styles.sheetActionIconBox, { backgroundColor: theme.surfaceSubtle }]}>
                  <Ionicons name="share-social-outline" size={18} color={theme.text} />
                </View>
                <View style={styles.sheetActionTextCol}>
                  <Text style={[styles.sheetActionLabel, { color: theme.text }]}>Share or save</Text>
                  <Text style={[styles.sheetActionDesc, { color: theme.textSecondary }]}>
                    Send to WhatsApp, Drive, or Files
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sheetActionRow}
                onPress={() => {
                  const item = selectedFileAction;
                  setSelectedFileAction(null);
                  handleDeleteFile(item);
                }}
              >
                <View style={[styles.sheetActionIconBox, { backgroundColor: 'rgba(220, 38, 38, 0.1)' }]}>
                  <Ionicons name="trash-outline" size={18} color="#DC2626" />
                </View>
                <View style={styles.sheetActionTextCol}>
                  <Text style={[styles.sheetActionLabel, { color: '#DC2626' }]}>Delete file</Text>
                  <Text style={[styles.sheetActionDesc, { color: theme.textSecondary }]}>
                    Remove from DocSahayak only
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      )}

      {/* ================================================================= */}
      {/* PHOTO LIGHTBOX MODAL */}
      {/* ================================================================= */}
      {previewImageItem && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setPreviewImageItem(null)}
        >
          <View style={styles.previewModalBackdrop}>
            <SafeAreaView style={styles.previewModalSafe} edges={['top', 'bottom']}>
              <View style={styles.previewTopBar}>
                <View style={styles.previewMetaCol}>
                  <Text style={styles.previewTitle} numberOfLines={1}>
                    {getReadableExportTitle(previewImageItem)}
                  </Text>
                  <Text style={styles.previewSubtitle}>
                    {previewImageItem.sizeFormatted || 'Saved image'} · {previewImageItem.format?.toUpperCase()}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setPreviewImageItem(null)}
                  style={styles.previewCloseBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={22} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={styles.previewImageStage}>
                <Image
                  source={{ uri: previewImageItem.uri }}
                  style={styles.previewImageFull}
                  resizeMode="contain"
                />
              </View>

              <View style={styles.previewBottomBar}>
                <TouchableOpacity
                  onPress={() => {
                    const target = previewImageItem;
                    setPreviewImageItem(null);
                    handleShare(target);
                  }}
                  style={styles.previewShareBtn}
                >
                  <Ionicons name="share-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.previewShareBtnText}>Share or save</Text>
                </TouchableOpacity>
              </View>
            </SafeAreaView>
          </View>
        </Modal>
      )}

      {/* Single Banner at bottom of Home only */}
      {!searchFocused && !normalizedSearch && <BannerAdView />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  stickyHeader: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 6,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 28,
  },

  // Header & Search
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  brandTitleRow: {
    flex: 1,
    paddingRight: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandLogoMark: {
    overflow: 'hidden',
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoMarkPro: {
    borderWidth: 1.2,
    borderColor: '#F59E0B',
  },
  brandTitle: {
    flexShrink: 1,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  inlineProTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#171541',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.55)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 3,
    overflow: 'hidden',
    position: 'relative',
  },
  proShimmerBeam: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    width: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  inlineProTagText: {
    color: '#FBBF24',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  avatarWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarProAura: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
  },
  headerAvatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerAvatarBtnPro: {
    borderWidth: 1.4,
    borderColor: '#F59E0B',
  },
  avatarCrownDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  headerProBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 12,
    gap: 4,
  },
  headerProBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 0,
  },
  quickPanel: {
    backgroundColor: '#30266B',
    padding: 18,
    gap: 10,
    borderRadius: 22,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: 'rgba(165, 180, 252, 0.22)',
    overflow: 'hidden',
    position: 'relative',
  },
  quickGlowTop: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: '#6366F1',
    opacity: 0.24,
    top: -62,
    right: -36,
  },
  quickGlowBottom: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#10B981',
    opacity: 0.14,
    bottom: -52,
    left: -24,
  },
  quickIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(185, 245, 221, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickHeading: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  quickTitle: { flex: 1, fontSize: 19, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
  quickHint: { fontSize: 13, lineHeight: 19, color: '#E1DBFF' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  quickButton: {
    flexGrow: 1,
    minWidth: 62,
    minHeight: 46,
    borderRadius: 13,
    backgroundColor: '#D4F8E9',
    borderWidth: 1,
    borderColor: 'rgba(19, 67, 54, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: { fontSize: 13.5, fontWeight: '800', color: '#134336' },
  gridToolTextCol: {
    flex: 1,
  },
  toolboxBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 13,
    paddingVertical: 14,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 16,
  },
  privacyActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 7,
    gap: 8,
  },
  privacyInlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  privacyInlineText: {
    fontSize: 11,
    fontWeight: '500',
  },
  openFileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  openFileBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  // Continue row
  continueSection: {
    marginTop: 4,
    marginBottom: 14,
  },
  continueEmptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 18,
    borderWidth: 1,
  },
  continueEmptyTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  continueEmptySub: {
    fontSize: 11,
    marginTop: 1,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  viewAllText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  recentCarousel: {
    gap: 12,
    paddingBottom: 4,
    paddingRight: 6,
  },
  recentVisualCard: {
    width: 152,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  recentPreviewStage: {
    height: 82,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  recentPreviewImg: {
    width: '100%',
    height: '100%',
  },
  miniDocSheet: {
    width: 48,
    height: 58,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    padding: 7,
    gap: 5,
    justifyContent: 'center',
    ...shadows.subtle,
  },
  miniDocLine: {
    height: 4,
    borderRadius: 2,
  },
  recentFormatPill: {
    position: 'absolute',
    top: 7,
    left: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
  },
  recentFormatText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  recentMoreOverlay: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentCardMeta: {
    padding: 10,
  },
  recentCardTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  recentCardSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },

  // Task Sections & 2-Column Converter Box Grid
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 11,
  },
  groupHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 12 },
  groupAccent: { width: 4, height: 17, borderRadius: 2 },
  boxGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginBottom: 20,
  },
  gridToolBox: {
    width: '48.3%',
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  resultRow: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    padding: 14, borderWidth: 1, borderRadius: 16,
  },
  bentoCircleIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Unified sheet rows
  sheetBlock: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 8,
  },
  listRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  listRowSquircle: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRowTextCol: {
    flex: 1,
    marginLeft: 13,
    marginRight: 8,
  },
  listRowTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  listRowSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 68,
  },
  emptyInner: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 2,
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  infoModalTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 8,
  },
  infoModalDesc: {
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 18,
  },
  infoModalPrimaryBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoModalPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  sheetHeader: {
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  sheetActionIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  sheetActionTextCol: {
    flex: 1,
  },
  sheetActionLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  sheetActionDesc: {
    fontSize: 11.5,
    marginTop: 1,
  },
  previewModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 12, 18, 0.96)',
  },
  previewModalSafe: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  previewTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  previewMetaCol: {
    flex: 1,
    marginRight: 12,
  },
  previewTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  previewSubtitle: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 12,
    marginTop: 2,
  },
  previewCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImageStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  previewImageFull: {
    width: '100%',
    height: '100%',
  },
  previewBottomBar: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  previewShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#4338CA',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 13,
  },
  previewShareBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
