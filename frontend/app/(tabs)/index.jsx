import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
  Animated,
  Easing,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import {
  useStorage,
  getReadableExportTitle,
  AUTO_DELETE_OPTIONS,
} from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import { checkHealth } from '../../src/services/api';
import { shareFile } from '../../src/utils/fileUtils';
import BannerAdView from '../../src/components/ads/BannerAdView';
import { shadows } from '../../src/theme';

const SEARCH_SUGGESTIONS = ['Passport', '50 KB', 'Signature'];

const ALL_SEARCHABLE_TOOLS = [
  {
    id: 'passport',
    title: 'Passport and ID studio',
    subtitle: 'Consular crop & print sheet',
    route: '/studio/passport',
    icon: 'person-circle-outline',
    iconColor: '#5E35E8',
    bgTint: '#EFEAFF',
    keywords: 'passport visa id photo sheet print 4x6 a4 50 kb',
  },
  {
    id: 'photo-resize',
    title: 'Photo resize',
    subtitle: 'Resize, crop & set DPI',
    route: '/(tabs)/photo',
    icon: 'crop-outline',
    iconColor: '#5E35E8',
    bgTint: '#EFEAFF',
    keywords: 'resize photo dpi crop mm cm inch passport 50 kb',
  },
  {
    id: 'signature',
    title: 'Signature',
    subtitle: 'Clean ink · under 20 KB',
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
    subtitle: 'UPSC, SSC & Visa quick flow',
    route: '/studio/presets',
    icon: 'bookmarks-outline',
    iconColor: '#D97706',
    bgTint: '#FEF3C7',
    keywords: 'exam preset upsc ssc neet visa passport 50 kb',
  },
  {
    id: 'compress',
    title: 'Compress KB',
    subtitle: 'Exact 20 KB, 50 KB or 100 KB limit',
    route: '/studio/compressor',
    icon: 'contract-outline',
    iconColor: '#059669',
    bgTint: '#E3F6EE',
    keywords: 'compress kb size 20 kb 50 kb 100 kb reduce file size',
  },
  {
    id: 'pdf-to-docx',
    title: 'PDF to Word',
    subtitle: 'Convert PDF to .docx',
    route: '/studio/pdf-to-docx',
    icon: 'swap-horizontal',
    iconColor: '#2563EB',
    bgTint: '#E8F1FF',
    keywords: 'pdf to word docx convert editable document',
  },
  {
    id: 'docx-to-pdf',
    title: 'Word to PDF',
    subtitle: 'Convert Word to PDF',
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

const PDF_CONVERTER_BOXES = [
  {
    id: 'pdf-to-docx',
    title: 'PDF to Word',
    subtitle: 'Convert PDF to .docx',
    route: '/studio/pdf-to-docx',
    icon: 'swap-horizontal',
    iconColor: '#1D4ED8',
    cardBg: '#1D4ED8',
    darkCardBg: '#173B9E',
    cardBorder: 'rgba(147,197,253,0.35)',
  },
  {
    id: 'docx-to-pdf',
    title: 'Word to PDF',
    subtitle: 'Convert .docx to PDF',
    route: '/studio/docx-to-pdf',
    icon: 'document-text-outline',
    iconColor: '#C2410C',
    cardBg: '#C2410C',
    darkCardBg: '#9A3412',
    cardBorder: 'rgba(253,186,116,0.35)',
  },
  {
    id: 'pdf-to-jpg',
    title: 'PDF to JPG',
    subtitle: 'Pages to JPG or ZIP',
    route: '/studio/pdf-to-images?format=jpg&title=PDF%20to%20JPG',
    icon: 'image-outline',
    iconColor: '#6D28D9',
    cardBg: '#6D28D9',
    darkCardBg: '#5B21B6',
    cardBorder: 'rgba(196,181,253,0.35)',
  },
  {
    id: 'pdf-to-images',
    title: 'PDF to images',
    subtitle: 'PNG, JPG or ZIP',
    route: '/studio/pdf-to-images?format=png&title=PDF%20to%20images',
    icon: 'albums-outline',
    iconColor: '#0369A1',
    cardBg: '#0369A1',
    darkCardBg: '#075985',
    cardBorder: 'rgba(125,211,252,0.35)',
  },
  {
    id: 'pdf-merge',
    title: 'Merge PDFs',
    subtitle: 'Combine PDFs cleanly',
    route: '/studio/pdf-merge',
    icon: 'layers-outline',
    iconColor: '#4338CA',
    cardBg: '#4338CA',
    darkCardBg: '#3730A3',
    cardBorder: 'rgba(165,180,252,0.35)',
  },
  {
    id: 'pdf-split',
    title: 'Split PDF',
    subtitle: 'Extract chosen pages',
    route: '/studio/pdf-split',
    icon: 'cut-outline',
    iconColor: '#0F766E',
    cardBg: '#0F766E',
    darkCardBg: '#115E59',
    cardBorder: 'rgba(94,234,212,0.35)',
  },
  {
    id: 'img-to-pdf',
    title: 'Images to PDF',
    subtitle: 'Photos & IDs to PDF',
    route: '/(tabs)/pdf',
    icon: 'images-outline',
    iconColor: '#BE123C',
    cardBg: '#BE123C',
    darkCardBg: '#9F1239',
    cardBorder: 'rgba(253,164,175,0.35)',
  },
  {
    id: 'pdf-compress',
    title: 'Compress PDF',
    subtitle: 'Shrink PDF size',
    route: '/studio/pdf-compress',
    icon: 'contract-outline',
    iconColor: '#047857',
    cardBg: '#047857',
    darkCardBg: '#065F46',
    cardBorder: 'rgba(110,231,183,0.35)',
  },
];

export default function HomeScreen() {
  const { theme, isDark } = useTheme();
  const {
    recentFiles,
    refreshRecentFiles,
    removeRecentFile,
    autoDeletePolicy,
    storageStats,
  } = useStorage();
  const { isPremium } = usePremium();
  const router = useRouter();

  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFileAction, setSelectedFileAction] = useState(null);
  const [previewImageItem, setPreviewImageItem] = useState(null);
  const [infoSheetType, setInfoSheetType] = useState(null); // 'pro' | 'docs' | null

  const proShimmer = useRef(new Animated.Value(0)).current;
  const proAura = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    checkHealth().catch(() => {});
  }, []);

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
    await Promise.all([checkHealth().catch(() => {}), refreshRecentFiles?.()]);
    setRefreshing(false);
  };

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const searchResults = useMemo(() => {
    if (!normalizedSearch) return [];
    return ALL_SEARCHABLE_TOOLS.filter((tool) =>
      `${tool.title} ${tool.subtitle} ${tool.keywords}`.toLowerCase().includes(normalizedSearch)
    );
  }, [normalizedSearch]);

  const continueRecentFiles = useMemo(() => {
    if (!normalizedSearch) return recentFiles.slice(0, 6);
    return recentFiles
      .filter((f) =>
        `${f.fileName || ''} ${getReadableExportTitle(f)}`.toLowerCase().includes(normalizedSearch)
      )
      .slice(0, 6);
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
      `Delete "${getReadableExportTitle(item)}" from FormFit?`,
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
                { backgroundColor: isPremium ? '#17132B' : theme.primary },
                isPremium && styles.brandLogoMarkPro,
              ]}
            >
              <Ionicons
                name="scan-outline"
                size={16}
                color={isPremium ? '#FBBF24' : '#FFFFFF'}
              />
            </View>
            <Text style={[styles.brandTitle, { color: theme.text }]}>FormFit</Text>
            {isPremium && (
              <TouchableOpacity
                onPress={() => setInfoSheetType('pro')}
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
            <TouchableOpacity
              onPress={() => setInfoSheetType('docs')}
              style={[styles.docsPillBtn, { backgroundColor: theme.surface }, shadows.subtle]}
              activeOpacity={0.78}
            >
              <Ionicons name="folder-open-outline" size={15} color={theme.primary} />
              <Text style={[styles.docsPillText, { color: theme.text }]}>Docs</Text>
              {recentFiles.length > 0 && (
                <View style={[styles.docsCountBadge, { backgroundColor: theme.badgeBg }]}>
                  <Text style={[styles.docsCountText, { color: theme.primary }]}>
                    {recentFiles.length}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            {!isPremium && (
              <TouchableOpacity
                onPress={() => setInfoSheetType('pro')}
                style={[styles.headerProBtn, { backgroundColor: '#17132B' }, shadows.subtle]}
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
                  { backgroundColor: isPremium ? '#17132B' : theme.surface },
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
                    <Ionicons name="sparkles" size={8} color="#17132B" />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Search bar */}
        <View style={[styles.searchBar, { backgroundColor: theme.surface }, shadows.subtle]}>
          <Ionicons name="search-outline" size={18} color={theme.primary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search tools, sizes, or formats..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={17} color={theme.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Suggestion chips */}
        <View style={styles.suggestionRow}>
          {SEARCH_SUGGESTIONS.map((chip) => {
            const active = normalizedSearch === chip.toLowerCase();
            return (
              <TouchableOpacity
                key={chip}
                onPress={() => setSearchQuery(active ? '' : chip)}
                activeOpacity={0.8}
                style={[
                  styles.suggestionChip,
                  {
                    backgroundColor: active ? theme.badgeBg : theme.surface,
                  },
                  shadows.subtle,
                ]}
              >
                <Text
                  style={[
                    styles.suggestionChipText,
                    { color: active ? theme.primary : theme.textSecondary },
                  ]}
                >
                  {chip}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.privacyActionRow}>
          <View style={styles.privacyInlineBadge}>
            <Ionicons name="shield-checkmark-outline" size={12} color={theme.success} />
            <Text style={[styles.privacyInlineText, { color: theme.textMuted }]}>
              Files are processed on your device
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
          /* LIVE SEARCH RESULTS (BOX GRID + MATCHING RECENT EXPORTS) */
          <>
            <View style={{ marginBottom: 18 }}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Matching tools</Text>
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
                    <Text style={[styles.emptyTitle, { color: theme.text }]}>No matching tools</Text>
                    <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                      Try "Passport", "50 KB", or "Signature".
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.boxGrid}>
                  {searchResults.map((tool) => (
                    <TouchableOpacity
                      key={tool.id}
                      activeOpacity={0.85}
                      onPress={() => router.push(tool.route)}
                      style={[
                        styles.gridToolBox,
                        {
                          backgroundColor: tool.iconColor,
                          borderColor: 'rgba(255,255,255,0.22)',
                        },
                        shadows.card,
                      ]}
                    >
                      <View style={styles.bentoTopRow}>
                        <View
                          style={[
                            styles.bentoCircleIcon,
                            { backgroundColor: '#FFFFFF' },
                          ]}
                        >
                          {tool.iconPack === 'mci' ? (
                            <MaterialCommunityIcons name={tool.icon} size={20} color={tool.iconColor} />
                          ) : (
                            <Ionicons name={tool.icon} size={20} color={tool.iconColor} />
                          )}
                        </View>
                        <Ionicons name="arrow-forward" size={16} color="rgba(255,255,255,0.92)" />
                      </View>
                      <Text style={[styles.bentoFeatureTitle, { color: '#FFFFFF' }]} numberOfLines={1}>
                        {tool.title}
                      </Text>
                      <Text style={[styles.bentoFeatureSub, { color: 'rgba(255,255,255,0.86)' }]} numberOfLines={1}>
                        {tool.subtitle}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </>
        ) : (
          <>
            {/* ================================================================= */}
            {/* 1. CONVERTERS & PDF TOOLS BOX GRID (RIGHT AFTER SEARCH BAR) */}
            {/* ================================================================= */}
            <Text style={[styles.sectionTitle, { color: theme.text }]}>PDF tools & converters</Text>

            <View style={styles.boxGrid}>
              {PDF_CONVERTER_BOXES.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.86}
                  onPress={() => router.push(item.route)}
                  style={[
                    styles.gridToolBox,
                    {
                      backgroundColor: isDark ? item.darkCardBg : item.cardBg,
                      borderColor: item.cardBorder,
                    },
                    shadows.card,
                  ]}
                >
                  <View style={styles.bentoTopRow}>
                    <View
                      style={[
                        styles.bentoCircleIcon,
                        { backgroundColor: '#FFFFFF' },
                      ]}
                    >
                      <Ionicons name={item.icon} size={19} color={item.iconColor} />
                    </View>
                    <Ionicons name="arrow-forward" size={16} color="rgba(255,255,255,0.92)" />
                  </View>
                  <Text style={[styles.bentoFeatureTitle, { color: '#FFFFFF' }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.bentoFeatureSub, { color: 'rgba(255,255,255,0.86)' }]} numberOfLines={1}>
                    {item.subtitle}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* ================================================================= */}
            {/* 2. PROMINENT EXAM PRESETS CARD */}
            {/* ================================================================= */}
            <TouchableOpacity
              activeOpacity={0.92}
              onPress={() => router.push('/studio/presets')}
              style={[
                styles.heroCard,
                { backgroundColor: isDark ? '#1B1635' : '#17132B' },
                shadows.elevated,
              ]}
            >
              <View style={styles.heroLeftCol}>
                <View style={styles.heroMicroPill}>
                  <Text style={styles.heroMicroPillText}>UPSC · SSC · Visa</Text>
                </View>
                <Text style={styles.heroTitle}>Exam presets</Text>
                <Text style={styles.heroSub}>
                  Choose exam, upload photo, done — sized to official rules automatically.
                </Text>
                <View style={styles.heroCtaBtn}>
                  <Text style={styles.heroCtaText}>Start preset flow</Text>
                  <Ionicons name="arrow-forward" size={14} color="#17132B" />
                </View>
              </View>

              <View style={styles.miniExamStack}>
                {['UPSC', 'SSC', 'Visa'].map((tag) => (
                  <View key={tag} style={styles.miniExamChip}>
                    <Ionicons name="checkmark-circle" size={12} color="#5E35E8" />
                    <Text style={styles.miniExamChipText}>{tag}</Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>

            {/* ================================================================= */}
            {/* 3. GROUPED BY TASK: PHOTO FOR A FORM (BOXES) */}
            {/* ================================================================= */}
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Photo for a form</Text>

            <View style={styles.bentoPairRow}>
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => router.push('/studio/passport')}
                style={[
                  styles.bentoFeatureCard,
                  {
                    backgroundColor: isDark ? 'rgba(94,53,232,0.18)' : '#ECE7FF',
                    borderColor: isDark ? 'rgba(255,255,255,0.08)' : theme.cardBorder,
                  },
                  shadows.subtle,
                ]}
              >
                <View style={styles.bentoTopRow}>
                  <View style={[styles.bentoCircleIcon, { backgroundColor: isDark ? '#2B2250' : '#FFFFFF' }]}>
                    <Ionicons name="person-circle-outline" size={20} color={theme.primary} />
                  </View>
                  <Ionicons name="arrow-forward" size={16} color={theme.primary} />
                </View>
                <Text style={[styles.bentoFeatureTitle, { color: theme.text }]}>Passport and ID studio</Text>
                <Text style={[styles.bentoFeatureSub, { color: theme.textSecondary }]}>
                  Country specs & A4 sheets
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => router.push('/(tabs)/photo')}
                style={[
                  styles.bentoFeatureCard,
                  {
                    backgroundColor: isDark ? 'rgba(37,99,235,0.18)' : '#E8F1FF',
                    borderColor: isDark ? 'rgba(255,255,255,0.08)' : theme.cardBorder,
                  },
                  shadows.subtle,
                ]}
              >
                <View style={styles.bentoTopRow}>
                  <View style={[styles.bentoCircleIcon, { backgroundColor: isDark ? '#172554' : '#FFFFFF' }]}>
                    <Ionicons name="crop" size={19} color="#2563EB" />
                  </View>
                  <Ionicons name="arrow-forward" size={16} color="#2563EB" />
                </View>
                <Text style={[styles.bentoFeatureTitle, { color: theme.text }]}>Photo resize</Text>
                <Text style={[styles.bentoFeatureSub, { color: theme.textSecondary }]}>
                  Crop, DPI & target KB
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.bentoPairRow, { marginBottom: 22 }]}>
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => router.push('/studio/signature')}
                style={[
                  styles.bentoFeatureCard,
                  {
                    backgroundColor: isDark ? 'rgba(8,145,178,0.18)' : '#E0F7FA',
                    borderColor: isDark ? 'rgba(255,255,255,0.08)' : theme.cardBorder,
                  },
                  shadows.subtle,
                ]}
              >
                <View style={styles.bentoTopRow}>
                  <View style={[styles.bentoCircleIcon, { backgroundColor: isDark ? '#12323D' : '#FFFFFF' }]}>
                    <MaterialCommunityIcons name="draw-pen" size={19} color="#0891B2" />
                  </View>
                  <Ionicons name="arrow-forward" size={16} color="#0891B2" />
                </View>
                <Text style={[styles.bentoFeatureTitle, { color: theme.text }]}>Signature</Text>
                <Text style={[styles.bentoFeatureSub, { color: theme.textSecondary }]}>
                  Clean ink · under 20 KB
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => router.push('/studio/presets')}
                style={[
                  styles.bentoFeatureCard,
                  {
                    backgroundColor: isDark ? 'rgba(217,119,6,0.18)' : '#FEF3C7',
                    borderColor: isDark ? 'rgba(255,255,255,0.08)' : theme.cardBorder,
                  },
                  shadows.subtle,
                ]}
              >
                <View style={styles.bentoTopRow}>
                  <View style={[styles.bentoCircleIcon, { backgroundColor: isDark ? '#3D2A0E' : '#FFFFFF' }]}>
                    <Ionicons name="bookmarks" size={18} color="#D97706" />
                  </View>
                  <Ionicons name="arrow-forward" size={16} color="#D97706" />
                </View>
                <Text style={[styles.bentoFeatureTitle, { color: theme.text }]}>Exam presets</Text>
                <Text style={[styles.bentoFeatureSub, { color: theme.textSecondary }]}>
                  UPSC, SSC & Visa
                </Text>
              </TouchableOpacity>
            </View>

            {/* ================================================================= */}
            {/* 4. GROUPED BY TASK: REDUCE FILE SIZE */}
            {/* ================================================================= */}
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Reduce file size</Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push('/studio/compressor')}
              style={[
                styles.wideTaskCard,
                {
                  backgroundColor: isDark ? 'rgba(5,150,105,0.18)' : '#E3F6EE',
                  borderColor: isDark ? 'rgba(255,255,255,0.08)' : theme.cardBorder,
                },
                shadows.subtle,
              ]}
            >
              <View style={[styles.bentoCircleIcon, { backgroundColor: isDark ? '#143329' : '#FFFFFF' }]}>
                <Ionicons name="contract" size={20} color="#059669" />
              </View>
              <View style={styles.wideTaskTextCol}>
                <Text style={[styles.bentoFeatureTitle, { color: theme.text }]}>Compress KB</Text>
                <Text style={[styles.bentoFeatureSub, { color: theme.textSecondary }]}>
                  Shrink portraits & scans under 20 KB, 50 KB, or 100 KB
                </Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color="#059669" />
            </TouchableOpacity>
          </>
        )}

        {/* ================================================================= */}
        {/* 5. RECENT FILES (AT THE BOTTOM OF HOME SCREEN) */}
        {/* ================================================================= */}
        <View style={styles.continueSection}>
          <View style={styles.recentHeaderRow}>
            <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>
              Recent files
            </Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/files')} activeOpacity={0.7}>
              <Text style={[styles.viewAllText, { color: theme.primary }]}>View all</Text>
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
                        <View style={styles.miniDocSheet}>
                          <View style={[styles.miniDocLine, { width: '72%', backgroundColor: docAccent }]} />
                          <View style={[styles.miniDocLine, { width: '90%', backgroundColor: '#CBD5E1' }]} />
                          <View style={[styles.miniDocLine, { width: '58%', backgroundColor: '#CBD5E1' }]} />
                        </View>
                      )}

                      <TouchableOpacity
                        onPress={() => setSelectedFileAction(item)}
                        style={styles.recentMoreOverlay}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="ellipsis-horizontal" size={14} color="#111827" />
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
      {/* PRO / DOCS BADGE EXPLANATION SHEET */}
      {/* ================================================================= */}
      {infoSheetType && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setInfoSheetType(null)}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setInfoSheetType(null)}
          >
            <View style={[styles.sheetContainer, { backgroundColor: theme.surface }]}>
              <View style={styles.sheetHandle} />

              {infoSheetType === 'pro' ? (
                <>
                  <Text style={[styles.infoModalTitle, { color: theme.text }]}>
                    {isPremium ? 'FormFit Pro active' : 'What FormFit Pro includes'}
                  </Text>
                  <Text style={[styles.infoModalDesc, { color: theme.textSecondary }]}>
                    • Zero ads across Home, conversions & exports{'\n'}
                    • 600 DPI master resolution unlocked permanently{'\n'}
                    • Up to 100 MB & 150-page PDF/Word conversions
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      setInfoSheetType(null);
                      router.push('/premium');
                    }}
                    style={[styles.infoModalPrimaryBtn, { backgroundColor: theme.primary }]}
                  >
                    <Text style={styles.infoModalPrimaryBtnText}>
                      {isPremium ? 'View membership' : 'View Pro plans'}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={[styles.infoModalTitle, { color: theme.text }]}>
                    What Docs shows ({recentFiles.length})
                  </Text>
                  <Text style={[styles.infoModalDesc, { color: theme.textSecondary }]}>
                    Docs holds all photos, signatures, and PDFs exported on your device ({storageStats.totalFormatted || '0 B'} used).{'\n'}
                    Auto-delete is currently set to: {retentionLabel}.
                  </Text>
                  <View style={styles.infoModalBtnRow}>
                    <TouchableOpacity
                      onPress={() => {
                        setInfoSheetType(null);
                        router.push('/(tabs)/files');
                      }}
                      style={[styles.infoModalPrimaryBtn, { flex: 1, backgroundColor: theme.primary }]}
                    >
                      <Text style={styles.infoModalPrimaryBtnText}>Open Docs</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        setInfoSheetType(null);
                        router.push('/(tabs)/settings');
                      }}
                      style={[styles.infoModalSecondaryBtn, { backgroundColor: theme.surfaceSubtle }]}
                    >
                      <Text style={[styles.infoModalSecondaryBtnText, { color: theme.text }]}>
                        Auto-delete
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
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
                    Remove from device storage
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
      <BannerAdView />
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandLogoMark: {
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
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  inlineProTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#17132B',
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
  docsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    height: 36,
    borderRadius: 12,
    gap: 5,
  },
  docsPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  docsCountBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 9,
  },
  docsCountText: {
    fontSize: 10.5,
    fontWeight: '800',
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
    height: 44,
    borderRadius: 14,
    paddingHorizontal: 14,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 0,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  suggestionChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  suggestionChipText: {
    fontSize: 11.5,
    fontWeight: '600',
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

  // Exam presets hero
  heroCard: {
    borderRadius: 22,
    padding: 18,
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLeftCol: {
    flex: 1,
    paddingRight: 12,
  },
  heroMicroPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    marginBottom: 7,
  },
  heroMicroPillText: {
    color: '#D8CEFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  heroSub: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 13,
  },
  heroCtaBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 11,
    gap: 6,
  },
  heroCtaText: {
    color: '#17132B',
    fontSize: 12.5,
    fontWeight: '800',
  },
  miniExamStack: {
    gap: 6,
  },
  miniExamChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    gap: 5,
  },
  miniExamChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1E293B',
  },

  // Task Sections & 2-Column Converter Box Grid
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 11,
  },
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
  bentoPairRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  bentoFeatureCard: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  bentoTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  bentoCircleIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoFeatureTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  bentoFeatureSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  wideTaskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    marginBottom: 22,
  },
  wideTaskTextCol: {
    flex: 1,
    marginLeft: 13,
    marginRight: 8,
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
  infoModalBtnRow: {
    flexDirection: 'row',
    gap: 10,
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
  infoModalSecondaryBtn: {
    paddingHorizontal: 16,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoModalSecondaryBtnText: {
    fontSize: 13.5,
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
    backgroundColor: '#5E35E8',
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
