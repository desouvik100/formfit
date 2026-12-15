import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TextInput,
  TouchableOpacity,
  Modal,
  RefreshControl,
  Switch,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage, getReadableExportTitle } from '../../src/context/StorageContext';
import { shareFile } from '../../src/utils/fileUtils';
import { openDownloads, supportsDownloads, showSaved } from '../../src/services/downloads';
import { formatFileSize } from '../../src/utils/unitConverter';
import Header from '../../src/components/common/Header';
import { shadows } from '../../src/theme';

const FILTERS = [
  { id: 'all', label: 'All Files', icon: 'layers-outline' },
  { id: 'pdf', label: 'PDFs', icon: 'document-text-outline' },
  { id: 'photo', label: 'Photos', icon: 'image-outline' },
  { id: 'signature', label: 'Signatures', icon: 'create-outline' },
  { id: 'compressor', label: 'Compressed', icon: 'contract-outline' },
];

const SORT_OPTIONS = [
  { id: 'date_desc', label: 'Newest First', icon: 'time-outline' },
  { id: 'date_asc', label: 'Oldest First', icon: 'hourglass-outline' },
  { id: 'size_desc', label: 'Largest Size', icon: 'arrow-down-circle-outline' },
  { id: 'size_asc', label: 'Smallest Size', icon: 'arrow-up-circle-outline' },
  { id: 'name_asc', label: 'Name (A to Z)', icon: 'text-outline' },
];

const tapHaptic = () => {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)?.catch?.(() => {});
  } catch {}
};

const matchesFilter = (item, filterId) => {
  if (filterId === 'all') return true;
  if (filterId === 'photo') return item.tool === 'photo' || item.tool === 'passport';
  if (filterId === 'pdf') return item.tool === 'pdf' || item.format === 'pdf';
  if (filterId === 'signature') return item.tool === 'signature';
  if (filterId === 'compressor') return item.tool === 'compressor';
  return true;
};

const isImageFormat = (fmt) => {
  const f = (fmt || '').toLowerCase();
  return f === 'jpg' || f === 'jpeg' || f === 'png' || f === 'webp';
};

const getFilePalette = (item, isDark, theme) => {
  const fmt = (item?.format || '').toLowerCase();
  if (fmt === 'pdf') {
    return {
      accent: '#E11D48',
      bg: isDark ? 'rgba(225, 29, 72, 0.16)' : '#FFF0F3',
      badgeBg: isDark ? 'rgba(225, 29, 72, 0.22)' : '#FFE4E6',
    };
  }
  if (fmt === 'docx' || fmt === 'doc') {
    return {
      accent: '#2563EB',
      bg: isDark ? 'rgba(37, 99, 235, 0.16)' : '#ECF3FF',
      badgeBg: isDark ? 'rgba(37, 99, 235, 0.22)' : '#DBEAFE',
    };
  }
  if (fmt === 'zip') {
    return {
      accent: '#D97706',
      bg: isDark ? 'rgba(217, 119, 6, 0.16)' : '#FEF3C7',
      badgeBg: isDark ? 'rgba(217, 119, 6, 0.22)' : '#FDE68A',
    };
  }
  return {
    accent: theme.primary,
    bg: theme.surfaceSubtle,
    badgeBg: theme.badgeBg,
  };
};

export default function MyFilesScreen() {
  const { theme, isDark } = useTheme();
  const router = useRouter();
  const {
    recentFiles,
    removeRecentFile,
    renameExport,
    storageStats, autoDownload, changeDownloads, downloadFile,
    refreshRecentFiles,
  } = useStorage();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [sortOption, setSortOption] = useState('date_desc');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [isSortModalOpen, setIsSortModalOpen] = useState(false);

  // Multi-select state
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [refreshing, setRefreshing] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [newName, setNewName] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);
  const [actionSheetItem, setActionSheetItem] = useState(null);
  const [photoPreviewItem, setPhotoPreviewItem] = useState(null);

  useFocusEffect(
    useCallback(() => {
      refreshRecentFiles();
    }, [refreshRecentFiles])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshRecentFiles();
    setRefreshing(false);
  };

  const categoryCounts = useMemo(() => {
    const counts = { all: recentFiles.length, pdf: 0, photo: 0, signature: 0, compressor: 0 };
    for (const item of recentFiles) {
      if (matchesFilter(item, 'pdf')) counts.pdf += 1;
      if (matchesFilter(item, 'photo')) counts.photo += 1;
      if (matchesFilter(item, 'signature')) counts.signature += 1;
      if (matchesFilter(item, 'compressor')) counts.compressor += 1;
    }
    return counts;
  }, [recentFiles]);

  const storageBreakdown = useMemo(() => {
    const groups = { pdf: 0, photo: 0, signature: 0, other: 0 };
    const counts = { pdf: 0, photo: 0, signature: 0, other: 0 };
    for (const item of recentFiles) {
      const bytes = Math.max(1, Number(item.sizeBytes || 0));
      if (item.format === 'pdf' || item.tool === 'pdf') {
        groups.pdf += bytes;
        counts.pdf += 1;
      } else if (item.tool === 'signature') {
        groups.signature += bytes;
        counts.signature += 1;
      } else if (item.tool === 'photo' || item.tool === 'passport' || isImageFormat(item.format)) {
        groups.photo += bytes;
        counts.photo += 1;
      } else {
        groups.other += bytes;
        counts.other += 1;
      }
    }
    const total = groups.pdf + groups.photo + groups.signature + groups.other;
    return [
      { id: 'pdf', label: 'PDFs', bytes: groups.pdf, count: counts.pdf, color: '#FB7185' },
      { id: 'photo', label: 'Photos', bytes: groups.photo, count: counts.photo, color: '#818CF8' },
      { id: 'signature', label: 'Signatures', bytes: groups.signature, count: counts.signature, color: '#22D3EE' },
      { id: 'other', label: 'Other', bytes: groups.other, count: counts.other, color: '#34D399' },
    ].map((seg) => ({
      ...seg,
      ratio: total > 0 ? seg.bytes / total : 0,
    }));
  }, [recentFiles]);

  const processedList = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const result = recentFiles.filter((item) => {
      if (!matchesFilter(item, activeFilter)) return false;
      if (q) {
        const haystack = `${item.fileName || ''} ${getReadableExportTitle(item)}`.toLowerCase();
        return haystack.includes(q);
      }
      return true;
    });

    result.sort((a, b) => {
      switch (sortOption) {
        case 'date_asc':
          return (a.createdAt || 0) - (b.createdAt || 0);
        case 'size_desc':
          return (b.sizeBytes || 0) - (a.sizeBytes || 0);
        case 'size_asc':
          return (a.sizeBytes || 0) - (b.sizeBytes || 0);
        case 'name_asc':
          return (a.fileName || '').localeCompare(b.fileName || '');
        case 'date_desc':
        default:
          return (b.createdAt || 0) - (a.createdAt || 0);
      }
    });

    return result;
  }, [recentFiles, activeFilter, searchQuery, sortOption]);

  const selectedBytes = useMemo(() => {
    let total = 0;
    for (const item of processedList) {
      if (selectedIds.has(item.id)) total += Number(item.sizeBytes || 0);
    }
    return formatFileSize(total);
  }, [processedList, selectedIds]);

  const toggleSelectId = (id) => {
    tapHaptic();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    tapHaptic();
    if (selectedIds.size === processedList.length && processedList.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(processedList.map((f) => f.id)));
    }
  };

  const handleBatchDelete = () => {
    if (selectedIds.size === 0) return;
    Alert.alert(
      'Delete Selected Files',
      `Remove from DocSahayak only · ${selectedIds.size} selected documents?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await removeRecentFile(Array.from(selectedIds));
            setSelectedIds(new Set());
            setIsMultiSelect(false);
          },
        },
      ]
    );
  };

  const handleOpenFile = async (item) => {
    if (!item?.uri) return;
    const fmt = (item.format || '').toLowerCase();
    if (fmt === 'pdf' || fmt === 'docx' || fmt === 'doc') {
      router.push({
        pathname: '/studio/pdf-viewer',
        params: {
          uri: item.uri,
          name: item.fileName || (fmt === 'pdf' ? 'Document.pdf' : 'Document.docx'),
        },
      });
    } else if (fmt === 'zip') {
      await handleShareOrDownload(item);
    } else {
      setPhotoPreviewItem(item);
    }
  };

  const handleShareOrDownload = async (item) => {
    try {
      let mime = 'application/octet-stream';
      if (item.format === 'pdf') mime = 'application/pdf';
      else if (item.format === 'docx') mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (isImageFormat(item.format)) mime = `image/${item.format || 'jpeg'}`;
      await shareFile(item.uri, mime, `Save or Share ${item.fileName}`);
    } catch (err) {
      Alert.alert('Action Failed', err.message || 'Unable to open system share dialog.');
    }
  };

  const handleDelete = (id, fileName) => {
    Alert.alert(
      'Delete Document',
      `Delete "${fileName}" from DocSahayak? Downloads will stay on your phone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await removeRecentFile(id);
            if (actionSheetItem?.id === id) setActionSheetItem(null);
          },
        },
      ]
    );
  };

  const formatDateSafe = (dateVal) => {
    try {
      const d = new Date(dateVal || Date.now());
      if (isNaN(d.getTime())) return 'Recently';
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch {
      return 'Recently';
    }
  };

  const hasActiveCriteria = activeFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="My files"
        subtitle={storageStats.totalFiles + ' exports · ' + storageStats.totalFormatted + ' in DocSahayak'}
        showBack
        rightAction={
          recentFiles.length > 0 ? (
            <View style={styles.headerRightActions}>
              <TouchableOpacity
                accessibilityLabel={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
                onPress={() => {
                  tapHaptic();
                  setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'));
                }}
                style={[styles.headerIconBtn, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}
                activeOpacity={0.75}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Ionicons name={viewMode === 'grid' ? 'list-outline' : 'grid-outline'} size={17} color={theme.text} />
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityLabel="Sort documents"
                onPress={() => {
                  tapHaptic();
                  setIsSortModalOpen(true);
                }}
                style={[styles.headerIconBtn, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}
                activeOpacity={0.75}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Ionicons name="swap-vertical-outline" size={17} color={theme.text} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  tapHaptic();
                  setIsMultiSelect((prev) => !prev);
                  setSelectedIds(new Set());
                }}
                style={[
                  styles.selectPillBtn,
                  {
                    backgroundColor: isMultiSelect ? theme.primary : theme.surface,
                    borderColor: isMultiSelect ? theme.primary : theme.cardBorder,
                  },
                  shadows.subtle,
                ]}
                activeOpacity={0.78}
              >
                <Text style={[styles.selectPillText, { color: isMultiSelect ? '#FFFFFF' : theme.text }]}>
                  {isMultiSelect ? 'Done' : 'Select'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null
        }
      />

      {/* Search Bar */}
      <View style={styles.searchWrapper}>
        <View style={[styles.searchPill, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}>
          <Ionicons name="search-outline" size={18} color={theme.primary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by document name or type"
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
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />}
      >
        {/* Vault Hero Summary + Auto-Download Control */}
        <View style={[styles.vaultCard, shadows.elevated]}>
          <View pointerEvents="none" style={styles.vaultGlowTop} />
          <View pointerEvents="none" style={styles.vaultGlowBottom} />

          <View style={styles.vaultTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.vaultEyebrow}>DOCSAHAYAK VAULT</Text>
              <View style={styles.vaultMetricRow}>
                <Text style={styles.vaultMetricValue}>{storageStats.totalFormatted}</Text>
                <Text style={styles.vaultMetricCount}>
                  · {storageStats.totalFiles} {storageStats.totalFiles === 1 ? 'file' : 'files'}
                </Text>
              </View>
            </View>

            {supportsDownloads && (
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.85}
                onPress={() => {
                  tapHaptic();
                  openDownloads();
                }}
                style={styles.vaultOpenBtn}
              >
                <Ionicons name="folder-open-outline" size={14} color="#134336" />
                <Text style={styles.vaultOpenBtnText}>Downloads</Text>
              </TouchableOpacity>
            )}
          </View>

          {recentFiles.length > 0 && (
            <View style={styles.breakdownWrap}>
              <View style={styles.breakdownTrack}>
                {storageBreakdown.map((seg) =>
                  seg.bytes > 0 ? (
                    <View
                      key={seg.id}
                      style={[
                        styles.breakdownSegment,
                        { flex: Math.max(seg.ratio, 0.04), backgroundColor: seg.color },
                      ]}
                    />
                  ) : null
                )}
              </View>
              <View style={styles.breakdownLegend}>
                {storageBreakdown
                  .filter((seg) => seg.bytes > 0)
                  .map((seg) => (
                    <TouchableOpacity
                      key={seg.id}
                      activeOpacity={0.75}
                      onPress={() => {
                        if (seg.id !== 'other') {
                          tapHaptic();
                          setActiveFilter(activeFilter === seg.id ? 'all' : seg.id);
                        }
                      }}
                      style={styles.legendChip}
                    >
                      <View style={[styles.legendDot, { backgroundColor: seg.color }]} />
                      <Text style={styles.legendLabel}>
                        {seg.label} ({seg.count})
                      </Text>
                    </TouchableOpacity>
                  ))}
              </View>
            </View>
          )}

          {supportsDownloads && (
            <View style={styles.vaultDivider}>
              <View style={styles.autoSaveRow}>
                <View style={styles.autoSaveIcon}>
                  <Ionicons name={autoDownload ? 'cloud-done-outline' : 'lock-closed-outline'} size={17} color="#BDF5DC" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.autoSaveTitle}>
                    {autoDownload ? 'Auto-save to Downloads / DocSahayak' : 'Private app storage'}
                  </Text>
                  <Text style={styles.autoSaveSub} numberOfLines={2}>
                    {autoDownload
                      ? 'New exports also save to Downloads. Deleting here leaves phone copies.'
                      : 'Keep new exports inside the app. Use a file menu to download a copy.'}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Save new exports to Downloads"
                  value={autoDownload}
                  thumbColor="#FFFFFF"
                  trackColor={{ true: '#10B981', false: 'rgba(255,255,255,0.22)' }}
                  onValueChange={(value) => changeDownloads(value).catch(() => Alert.alert('Could not update preference'))}
                />
              </View>
            </View>
          )}
        </View>

        {/* Category Filter Pills */}
        <View style={styles.filterSection}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
            {FILTERS.map((f) => {
              const isActive = activeFilter === f.id;
              const count = categoryCounts[f.id] || 0;
              return (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => {
                    tapHaptic();
                    setActiveFilter(f.id);
                  }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: isActive ? theme.primary : theme.surface,
                      borderColor: isActive ? theme.primary : theme.cardBorder,
                    },
                    shadows.subtle,
                  ]}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={f.icon}
                    size={14}
                    color={isActive ? '#FFFFFF' : theme.textSecondary}
                  />
                  <Text style={[styles.filterChipText, { color: isActive ? '#FFFFFF' : theme.text }]}>
                    {f.label}
                  </Text>
                  <View
                    style={[
                      styles.filterCountPill,
                      {
                        backgroundColor: isActive ? 'rgba(255,255,255,0.22)' : theme.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterCountText,
                        { color: isActive ? '#FFFFFF' : theme.textSecondary },
                      ]}
                    >
                      {count}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Multi-Select Action Bar */}
        {isMultiSelect && (
          <View style={[styles.multiSelectBar, { backgroundColor: theme.surface, borderColor: theme.primary }, shadows.subtle]}>
            <TouchableOpacity onPress={handleSelectAll} style={styles.selectAllRow}>
              <Ionicons
                name={selectedIds.size === processedList.length && processedList.length > 0 ? 'checkbox' : 'square-outline'}
                size={19}
                color={theme.primary}
              />
              <View>
                <Text style={[styles.selectAllText, { color: theme.text }]}>
                  {selectedIds.size === processedList.length && processedList.length > 0 ? 'Deselect All' : 'Select All'}
                </Text>
                <Text style={[styles.selectSubText, { color: theme.textSecondary }]}>
                  {selectedIds.size} selected · {selectedBytes}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleBatchDelete}
              disabled={selectedIds.size === 0}
              style={[
                styles.batchDeleteBtn,
                { backgroundColor: theme.dangerBg, opacity: selectedIds.size > 0 ? 1 : 0.45 },
              ]}
            >
              <Ionicons name="trash-outline" size={15} color={theme.danger} />
              <Text style={[styles.batchDeleteText, { color: theme.danger }]}>Delete ({selectedIds.size})</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Section Readout */}
        <View style={styles.listHeaderRow}>
          <Text style={[styles.listHeaderOverline, { color: theme.textMuted }]}>
            {processedList.length} {processedList.length === 1 ? 'DOCUMENT' : 'DOCUMENTS'}
          </Text>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setIsSortModalOpen(true)}
            style={styles.sortReadoutBtn}
          >
            <Text style={[styles.sortReadout, { color: theme.badgeText }]}>
              {SORT_OPTIONS.find((s) => s.id === sortOption)?.label}
            </Text>
            <Ionicons name="chevron-down" size={13} color={theme.badgeText} />
          </TouchableOpacity>
        </View>

        {/* Empty State or Files Grid/List */}
        {processedList.length === 0 ? (
          <View style={[styles.emptyContainer, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}>
            <View style={[styles.emptyStage, { backgroundColor: isDark ? '#1E2130' : '#F4F1FF' }]}>
              <View style={[styles.emptyDocBack, { backgroundColor: isDark ? '#2A2F45' : '#E0DBFF' }]} />
              <View style={[styles.emptyDocFront, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
                <Ionicons
                  name={hasActiveCriteria ? 'search-outline' : 'documents-outline'}
                  size={28}
                  color={theme.primary}
                />
              </View>
            </View>

            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {hasActiveCriteria ? 'No matching documents' : 'Your vault is empty'}
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              {searchQuery.trim()
                ? `Nothing matched "${searchQuery}". Try another keyword or clear filters.`
                : hasActiveCriteria
                ? 'No exports in this category yet. Switch back to all files or create one below.'
                : 'Resized photos, clean signatures, and merged PDFs you save will be organized here.'}
            </Text>

            {hasActiveCriteria ? (
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => {
                  tapHaptic();
                  setSearchQuery('');
                  setActiveFilter('all');
                }}
                style={[styles.emptyPrimaryBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={styles.emptyPrimaryBtnText}>Show all files</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.emptyQuickActions}>
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => { tapHaptic(); router.push('/(tabs)/photo'); }}
                  style={[styles.emptyActionChip, { backgroundColor: theme.badgeBg }]}
                >
                  <Ionicons name="crop-outline" size={15} color={theme.badgeText} />
                  <Text style={[styles.emptyActionText, { color: theme.badgeText }]}>Photo studio</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => { tapHaptic(); router.push('/(tabs)/pdf'); }}
                  style={[styles.emptyActionChip, { backgroundColor: theme.badgeBg }]}
                >
                  <Ionicons name="images-outline" size={15} color={theme.badgeText} />
                  <Text style={[styles.emptyActionText, { color: theme.badgeText }]}>Photo to PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => { tapHaptic(); router.push('/studio/toolbox'); }}
                  style={[styles.emptyActionChip, { backgroundColor: theme.badgeBg }]}
                >
                  <Ionicons name="scan-outline" size={15} color={theme.badgeText} />
                  <Text style={[styles.emptyActionText, { color: theme.badgeText }]}>More tools</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        ) : viewMode === 'grid' ? (
          <View style={styles.gridWrap}>
            {processedList.map((item) => {
              const isImg = isImageFormat(item.format);
              const isSelected = selectedIds.has(item.id);
              const pal = getFilePalette(item, isDark, theme);

              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.84}
                  onPress={() => (isMultiSelect ? toggleSelectId(item.id) : handleOpenFile(item))}
                  onLongPress={() => {
                    if (!isMultiSelect) {
                      tapHaptic();
                      setIsMultiSelect(true);
                      setSelectedIds(new Set([item.id]));
                    }
                  }}
                  style={[
                    styles.gridCard,
                    { backgroundColor: theme.surface, borderColor: theme.cardBorder },
                    isSelected && { borderColor: theme.primary, borderWidth: 1.8 },
                    shadows.card,
                  ]}
                >
                  <View style={[styles.gridPreviewStage, { backgroundColor: pal.bg }]}>
                    {isImg ? (
                      <Image source={{ uri: item.uri }} style={styles.gridPreviewImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.miniSheet, { backgroundColor: isDark ? '#1E2130' : '#FFFFFF' }]}>
                        <View style={[styles.miniSheetLine, { width: '68%', backgroundColor: pal.accent }]} />
                        <View style={[styles.miniSheetLine, { width: '92%', backgroundColor: isDark ? '#3B4158' : '#CBD5E1' }]} />
                        <View style={[styles.miniSheetLine, { width: '74%', backgroundColor: isDark ? '#3B4158' : '#CBD5E1' }]} />
                        <View style={[styles.miniSheetLine, { width: '50%', backgroundColor: isDark ? '#3B4158' : '#CBD5E1' }]} />
                      </View>
                    )}

                    <View style={styles.gridFormatPill}>
                      <Text style={styles.gridFormatText}>{(item.format || 'FILE').toUpperCase()}</Text>
                    </View>

                    {isMultiSelect ? (
                      <View style={styles.gridCornerOverlay}>
                        <Ionicons
                          name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                          size={20}
                          color={isSelected ? theme.primary : '#FFFFFF'}
                        />
                      </View>
                    ) : (
                      <TouchableOpacity
                        accessibilityLabel={'File options for ' + item.fileName}
                        onPress={() => {
                          tapHaptic();
                          setActionSheetItem(item);
                        }}
                        style={[
                          styles.gridCornerOverlay,
                          { backgroundColor: isDark ? 'rgba(22, 24, 34, 0.86)' : 'rgba(255, 255, 255, 0.9)' },
                        ]}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="ellipsis-horizontal" size={14} color={isDark ? '#F9FAFB' : '#111827'} />
                      </TouchableOpacity>
                    )}

                    {supportsDownloads && (
                      <View
                        style={[
                          styles.gridStatusPill,
                          {
                            backgroundColor: item.downloadUri
                              ? 'rgba(5, 150, 105, 0.9)'
                              : item.downloadStatus === 'failed'
                              ? 'rgba(217, 119, 6, 0.92)'
                              : 'rgba(17, 24, 39, 0.7)',
                          },
                        ]}
                      >
                        <Ionicons
                          name={
                            item.downloadUri
                              ? 'checkmark-circle'
                              : item.downloadStatus === 'failed'
                              ? 'alert-circle'
                              : 'phone-portrait-outline'
                          }
                          size={10}
                          color="#FFFFFF"
                        />
                        <Text style={styles.gridStatusText}>
                          {item.downloadUri ? 'Saved' : item.downloadStatus === 'failed' ? 'Retry' : 'App'}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.gridCardBody}>
                    <Text style={[styles.gridCardTitle, { color: theme.text }]} numberOfLines={1}>
                      {getReadableExportTitle(item)}
                    </Text>
                    <View style={styles.rowMetaLine}>
                      <Text style={[styles.rowFileSize, { color: theme.textSecondary }]}>
                        {item.sizeFormatted || 'Saved'}
                      </Text>
                      <Text style={[styles.rowMetaDot, { color: theme.textMuted }]}>•</Text>
                      <Text style={[styles.rowFileDate, { color: theme.textMuted }]}>
                        {formatDateSafe(item.createdAt)}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          processedList.map((item) => {
            const isImg = isImageFormat(item.format);
            const isPdf = item.format === 'pdf';
            const isSelected = selectedIds.has(item.id);
            const pal = getFilePalette(item, isDark, theme);

            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.78}
                onPress={() => (isMultiSelect ? toggleSelectId(item.id) : handleOpenFile(item))}
                onLongPress={() => {
                  if (!isMultiSelect) {
                    tapHaptic();
                    setIsMultiSelect(true);
                    setSelectedIds(new Set([item.id]));
                  }
                }}
                style={[
                  styles.fileRowCard,
                  { backgroundColor: theme.surface, borderColor: theme.cardBorder },
                  isSelected && { borderColor: theme.primary, borderWidth: 1.5 },
                ]}
              >
                {isMultiSelect && (
                  <View style={styles.checkboxBox}>
                    <Ionicons
                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={19}
                      color={isSelected ? theme.primary : theme.textMuted}
                    />
                  </View>
                )}

                {isImg ? (
                  <Image source={{ uri: item.uri }} style={styles.rowThumbnail} resizeMode="cover" />
                ) : (
                  <View style={[styles.rowFormatBadge, { backgroundColor: pal.badgeBg }]}>
                    <Text style={[styles.rowFormatText, { color: pal.accent }]}>
                      {item.format?.toUpperCase() || 'FILE'}
                    </Text>
                  </View>
                )}

                <View style={styles.rowTextCol}>
                  <Text style={[styles.rowFileName, { color: theme.text }]} numberOfLines={1}>
                    {getReadableExportTitle(item)}
                  </Text>
                  <View style={styles.rowMetaLine}>
                    <Text style={[styles.rowFileSize, { color: theme.textSecondary }]}>
                      {item.sizeFormatted || 'Saved'}
                    </Text>
                    <Text style={[styles.rowMetaDot, { color: theme.textMuted }]}>•</Text>
                    <Text style={[styles.rowFileDate, { color: theme.textMuted }]}>
                      {formatDateSafe(item.createdAt)}
                    </Text>
                    {supportsDownloads && (
                      <>
                        <Text style={[styles.rowMetaDot, { color: theme.textMuted }]}>•</Text>
                        <Text
                          style={[
                            styles.downloadStatusInline,
                            {
                              color: item.downloadUri
                                ? theme.success
                                : item.downloadStatus === 'failed'
                                ? theme.warning
                                : theme.textSecondary,
                            },
                          ]}
                        >
                          {item.downloadUri
                            ? 'Downloaded'
                            : item.downloadStatus === 'failed'
                            ? 'Retry download'
                            : 'In DocSahayak'}
                        </Text>
                      </>
                    )}
                  </View>
                </View>

                {!isMultiSelect && (
                  <View style={styles.rowActionsRight}>
                    {isPdf && (
                      <TouchableOpacity
                        onPress={() => handleOpenFile(item)}
                        style={[styles.rowIconBtn, { backgroundColor: theme.badgeBg }]}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="eye-outline" size={16} color={theme.badgeText} />
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      accessibilityLabel={'File options for ' + item.fileName}
                      onPress={() => {
                        tapHaptic();
                        setActionSheetItem(item);
                      }}
                      style={[styles.rowIconBtn, { backgroundColor: theme.surfaceSubtle }]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={15} color={theme.textSecondary} />
                    </TouchableOpacity>
                  </View>
                )}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Sort Options Modal */}
      <Modal
        visible={isSortModalOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setIsSortModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setIsSortModalOpen(false)}
        >
          <View style={[styles.sortModalBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sheetHandle} />
            <Text style={[styles.sortModalTitle, { color: theme.text }]}>Sort Documents</Text>

            {SORT_OPTIONS.map((opt) => {
              const isPicked = sortOption === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => {
                    tapHaptic();
                    setSortOption(opt.id);
                    setIsSortModalOpen(false);
                  }}
                  style={[styles.sortModalRow, isPicked && { backgroundColor: theme.badgeBg }]}
                >
                  <View style={styles.sortOptionLeft}>
                    <Ionicons
                      name={opt.icon}
                      size={18}
                      color={isPicked ? theme.badgeText : theme.textSecondary}
                    />
                    <Text style={[styles.sortModalLabel, { color: isPicked ? theme.badgeText : theme.text }]}>
                      {opt.label}
                    </Text>
                  </View>
                  {isPicked && <Ionicons name="checkmark-circle" size={18} color={theme.badgeText} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Rename Modal */}
      {renaming && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setRenaming(null)}>
          <View style={[styles.modalBackdrop, { justifyContent: 'center', padding: 20 }]}>
            <View style={[styles.renameDialog, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.elevated]}>
              <View style={styles.renameHeader}>
                <View style={[styles.actionSheetIcon, { backgroundColor: theme.badgeBg }]}>
                  <Ionicons name="pencil-outline" size={18} color={theme.badgeText} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.renameTitle, { color: theme.text }]}>Rename file</Text>
                  <Text style={[styles.renameSubtitle, { color: theme.textSecondary }]}>
                    Extension stays the same
                  </Text>
                </View>
              </View>

              <TextInput
                value={newName}
                onChangeText={setNewName}
                autoFocus
                maxLength={72}
                placeholder="Enter file name"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.renameInput,
                  {
                    color: theme.text,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.borderStrong,
                  },
                ]}
              />

              <View style={styles.renameActions}>
                <TouchableOpacity
                  disabled={renamingBusy}
                  onPress={() => setRenaming(null)}
                  style={[styles.renameBtnSecondary, { backgroundColor: theme.surfaceSubtle }]}
                >
                  <Text style={[styles.renameBtnSecondaryText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={renamingBusy}
                  onPress={async () => {
                    setRenamingBusy(true);
                    try {
                      await renameExport(renaming, newName);
                      setRenaming(null);
                    } catch (e) {
                      Alert.alert('Rename failed', e.message);
                    } finally {
                      setRenamingBusy(false);
                    }
                  }}
                  style={[styles.renameBtnPrimary, { backgroundColor: theme.primary }]}
                >
                  <Text style={styles.renameBtnPrimaryText}>
                    {renamingBusy ? 'Saving…' : 'Save name'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Action Bottom Sheet */}
      {actionSheetItem && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setActionSheetItem(null)}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setActionSheetItem(null)}
          >
            <View style={[styles.actionSheetBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.actionSheetHeaderRow}>
                {isImageFormat(actionSheetItem.format) ? (
                  <Image source={{ uri: actionSheetItem.uri }} style={styles.sheetThumb} resizeMode="cover" />
                ) : (
                  <View style={[styles.sheetThumbBadge, { backgroundColor: getFilePalette(actionSheetItem, isDark, theme).badgeBg }]}>
                    <Text style={[styles.rowFormatText, { color: getFilePalette(actionSheetItem, isDark, theme).accent }]}>
                      {(actionSheetItem.format || 'FILE').toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.actionSheetTitle, { color: theme.text }]} numberOfLines={1}>
                    {getReadableExportTitle(actionSheetItem)}
                  </Text>
                  <Text style={[styles.actionSheetSub, { color: theme.textSecondary }]} numberOfLines={1}>
                    {actionSheetItem.fileName} · {actionSheetItem.sizeFormatted}
                  </Text>
                </View>
              </View>

              <View style={[styles.sheetDivider, { backgroundColor: theme.border }]} />

              {supportsDownloads && (
                <TouchableOpacity
                  style={styles.actionSheetRow}
                  onPress={async () => {
                    const item = actionSheetItem;
                    setActionSheetItem(null);
                    showSaved(await downloadFile(item));
                  }}
                >
                  <View style={[styles.actionSheetIcon, { backgroundColor: theme.badgeBg }]}>
                    <Ionicons name="download-outline" size={19} color={theme.badgeText} />
                  </View>
                  <View style={styles.sheetActionCol}>
                    <Text style={[styles.actionSheetRowText, { color: theme.badgeText }]}>
                      {actionSheetItem.downloadUri ? 'Download another copy' : 'Save to Downloads'}
                    </Text>
                    <Text style={[styles.actionSheetRowDesc, { color: theme.textSecondary }]}>
                      Save to Downloads / DocSahayak
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.actionSheetRow}
                onPress={() => {
                  setNewName(actionSheetItem.fileName.replace(/\.[^.]+$/, ''));
                  setRenaming(actionSheetItem);
                  setActionSheetItem(null);
                }}
              >
                <View style={[styles.actionSheetIcon, { backgroundColor: theme.surfaceSubtle }]}>
                  <Ionicons name="pencil-outline" size={18} color={theme.text} />
                </View>
                <View style={styles.sheetActionCol}>
                  <Text style={[styles.actionSheetRowText, { color: theme.text }]}>Rename in DocSahayak</Text>
                  <Text style={[styles.actionSheetRowDesc, { color: theme.textSecondary }]}>
                    Update the file name inside the app
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionSheetRow}
                onPress={() => {
                  const item = actionSheetItem;
                  setActionSheetItem(null);
                  handleOpenFile(item);
                }}
              >
                <View style={[styles.actionSheetIcon, { backgroundColor: theme.badgeBg }]}>
                  <Ionicons name="eye-outline" size={18} color={theme.badgeText} />
                </View>
                <View style={styles.sheetActionCol}>
                  <Text style={[styles.actionSheetRowText, { color: theme.text }]}>
                    {actionSheetItem.format === 'zip' ? 'Share ZIP' : 'Open file'}
                  </Text>
                  <Text style={[styles.actionSheetRowDesc, { color: theme.textSecondary }]}>
                    {actionSheetItem.format === 'zip' ? 'Send the archive to another app' : 'Preview in DocSahayak'}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionSheetRow}
                onPress={() => {
                  const item = actionSheetItem;
                  setActionSheetItem(null);
                  handleShareOrDownload(item);
                }}
              >
                <View style={[styles.actionSheetIcon, { backgroundColor: theme.surfaceSubtle }]}>
                  <Ionicons name="share-social-outline" size={18} color={theme.text} />
                </View>
                <View style={styles.sheetActionCol}>
                  <Text style={[styles.actionSheetRowText, { color: theme.text }]}>Share</Text>
                  <Text style={[styles.actionSheetRowDesc, { color: theme.textSecondary }]}>
                    Send via apps, WhatsApp, or Drive
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionSheetRow}
                onPress={() => {
                  const item = actionSheetItem;
                  setActionSheetItem(null);
                  handleDelete(item.id, item.fileName);
                }}
              >
                <View style={[styles.actionSheetIcon, { backgroundColor: theme.dangerBg }]}>
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                </View>
                <View style={styles.sheetActionCol}>
                  <Text style={[styles.actionSheetRowText, { color: theme.danger }]}>Delete from DocSahayak</Text>
                  <Text style={[styles.actionSheetRowDesc, { color: theme.textSecondary }]}>
                    Downloads stay on your phone
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      )}

      {/* Photo Preview Modal */}
      {photoPreviewItem && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setPhotoPreviewItem(null)}
        >
          <View style={styles.imageModalBackdrop}>
            <SafeAreaView style={styles.imageModalSafe} edges={['top', 'bottom']}>
              <View style={styles.imageModalTopBar}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={styles.imageModalTitle} numberOfLines={1}>
                    {getReadableExportTitle(photoPreviewItem)}
                  </Text>
                  <Text style={styles.imageModalSubtitle} numberOfLines={1}>
                    {photoPreviewItem.sizeFormatted || 'Saved image'} · {(photoPreviewItem.format || 'IMG').toUpperCase()}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setPhotoPreviewItem(null)} style={styles.imageModalCloseBtn}>
                  <Ionicons name="close" size={22} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <Image
                source={{ uri: photoPreviewItem.uri }}
                style={styles.fullScreenImage}
                resizeMode="contain"
              />

              <View style={styles.imageModalBottomBar}>
                <TouchableOpacity
                  style={[styles.imageModalShareBtn, { backgroundColor: theme.primary }]}
                  onPress={() => handleShareOrDownload(photoPreviewItem)}
                >
                  <Ionicons name="share-social" size={17} color="#FFFFFF" />
                  <Text style={styles.imageModalShareText}>Share</Text>
                </TouchableOpacity>
              </View>
            </SafeAreaView>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectPillBtn: {
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchWrapper: {
    paddingHorizontal: 16,
    paddingTop: 6,
    marginBottom: 12,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 0,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 42,
  },

  // Vault Hero Card
  vaultCard: {
    backgroundColor: '#1E1B4B',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(165, 180, 252, 0.22)',
    overflow: 'hidden',
    position: 'relative',
    gap: 14,
  },
  vaultGlowTop: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: '#6366F1',
    opacity: 0.25,
    top: -65,
    right: -35,
  },
  vaultGlowBottom: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#10B981',
    opacity: 0.14,
    bottom: -52,
    left: -25,
  },
  vaultTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  vaultEyebrow: {
    color: '#A5B4FC',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4,
  },
  vaultMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexWrap: 'wrap',
  },
  vaultMetricValue: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  vaultMetricCount: {
    color: '#DED9FA',
    fontSize: 13.5,
    fontWeight: '600',
  },
  vaultOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#D4F8E9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  vaultOpenBtnText: {
    color: '#134336',
    fontSize: 12,
    fontWeight: '800',
  },
  breakdownWrap: {
    gap: 9,
  },
  breakdownTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    flexDirection: 'row',
    overflow: 'hidden',
    gap: 2,
  },
  breakdownSegment: {
    height: '100%',
    borderRadius: 999,
  },
  breakdownLegend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  legendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  legendLabel: {
    color: '#E5DEFF',
    fontSize: 11.5,
    fontWeight: '600',
  },
  vaultDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
    paddingTop: 12,
  },
  autoSaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  autoSaveIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(189, 245, 220, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoSaveTitle: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  autoSaveSub: {
    color: '#C7C2EC',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 1,
  },

  // Filters
  filterSection: {
    marginBottom: 14,
  },
  filterScroll: {
    gap: 8,
    paddingRight: 6,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  filterCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  filterCountText: {
    fontSize: 10.5,
    fontWeight: '800',
  },

  // Multi select bar
  multiSelectBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 12,
  },
  selectAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  selectAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  selectSubText: {
    fontSize: 11,
    fontWeight: '500',
  },
  batchDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  batchDeleteText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // List header
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  listHeaderOverline: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  sortReadoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sortReadout: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Empty state
  emptyContainer: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  emptyStage: {
    width: 96,
    height: 82,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    position: 'relative',
  },
  emptyDocBack: {
    position: 'absolute',
    width: 52,
    height: 60,
    borderRadius: 12,
    transform: [{ rotate: '-8deg' }, { translateX: -6 }],
  },
  emptyDocFront: {
    width: 56,
    height: 64,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 5,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 280,
    marginBottom: 16,
  },
  emptyPrimaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyQuickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  emptyActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  emptyActionText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // 2-Column Visual Grid
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  gridCard: {
    width: '48.3%',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  gridPreviewStage: {
    height: 112,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  gridPreviewImage: {
    width: '100%',
    height: '100%',
  },
  miniSheet: {
    width: 56,
    height: 70,
    borderRadius: 10,
    padding: 8,
    gap: 6,
    justifyContent: 'center',
    ...shadows.subtle,
  },
  miniSheetLine: {
    height: 4.5,
    borderRadius: 2.5,
  },
  gridFormatPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
  },
  gridFormatText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  gridCornerOverlay: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridStatusPill: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  gridStatusText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
  gridCardBody: {
    padding: 11,
    gap: 3,
  },
  gridCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },

  // List Rows
  fileRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 9,
    ...shadows.subtle,
  },
  checkboxBox: {
    marginRight: 9,
  },
  rowThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  rowFormatBadge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowFormatText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  rowTextCol: {
    flex: 1,
    marginLeft: 12,
    marginRight: 6,
    gap: 3,
  },
  rowFileName: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  rowFileSize: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rowMetaDot: {
    fontSize: 10,
  },
  rowFileDate: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  downloadStatusInline: {
    fontSize: 11,
    fontWeight: '700',
  },
  rowActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Modals & Sheets
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    justifyContent: 'flex-end',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sortModalBox: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  sortModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 10,
  },
  sortModalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  sortOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sortModalLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  renameDialog: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 14,
    width: '100%',
  },
  renameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  renameTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  renameSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  renameInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
  },
  renameActions: {
    flexDirection: 'row',
    gap: 10,
  },
  renameBtnSecondary: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  renameBtnSecondaryText: {
    fontSize: 14,
    fontWeight: '700',
  },
  renameBtnPrimary: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  renameBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  actionSheetBox: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  actionSheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  sheetThumb: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: '#E2E8F0',
  },
  sheetThumbBadge: {
    width: 44,
    height: 44,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionSheetTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  actionSheetSub: {
    fontSize: 12,
    marginTop: 2,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  actionSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  actionSheetIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  sheetActionCol: {
    flex: 1,
  },
  actionSheetRowText: {
    fontSize: 14,
    fontWeight: '600',
  },
  actionSheetRowDesc: {
    fontSize: 11.5,
    marginTop: 1,
  },

  // Fullscreen Photo Modal
  imageModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 12, 18, 0.96)',
  },
  imageModalSafe: {
    flex: 1,
    justifyContent: 'space-between',
  },
  imageModalTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  imageModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  imageModalSubtitle: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.65)',
    marginTop: 2,
  },
  imageModalCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenImage: {
    flex: 1,
    width: '100%',
  },
  imageModalBottomBar: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
  },
  imageModalShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 13,
    gap: 8,
  },
  imageModalShareText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
