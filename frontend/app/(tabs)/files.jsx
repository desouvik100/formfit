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
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage, getReadableExportTitle } from '../../src/context/StorageContext';
import { shareFile, viewPdfDocument } from '../../src/utils/fileUtils';
import { formatFileSize } from '../../src/utils/unitConverter';
import Header from '../../src/components/common/Header';
import { shadows, radius } from '../../src/theme';

const FILTERS = [
  { id: 'all', label: 'All Files' },
  { id: 'pdf', label: 'PDFs' },
  { id: 'photo', label: 'Photos' },
  { id: 'signature', label: 'Signatures' },
  { id: 'compressor', label: 'Compressed' },
];

const SORT_OPTIONS = [
  { id: 'date_desc', label: 'Newest First' },
  { id: 'date_asc', label: 'Oldest First' },
  { id: 'size_desc', label: 'Largest Size' },
  { id: 'size_asc', label: 'Smallest Size' },
  { id: 'name_asc', label: 'Name (A to Z)' },
];

export default function MyFilesScreen() {
  const { theme, isDark } = useTheme();
  const router = useRouter();
  const {
    recentFiles,
    removeRecentFile,
    renameExport,
    storageStats,
    refreshRecentFiles,
  } = useStorage();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [sortOption, setSortOption] = useState('date_desc');
  const [isSortModalOpen, setIsSortModalOpen] = useState(false);

  // Multi-select state
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [refreshing, setRefreshing] = useState(false);
  const [renaming,setRenaming]=useState(null);
  const [newName,setNewName]=useState('');
  const [renamingBusy,setRenamingBusy]=useState(false);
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

  const storageBreakdown = useMemo(() => {
    let photosBytes = 0;
    let signaturesBytes = 0;
    let compressorBytes = 0;
    let pdfBytes = 0;

    for (const f of recentFiles) {
      const bytes = f.sizeBytes || 0;
      if (f.tool === 'passport' || f.tool === 'photo') {
        photosBytes += bytes;
      } else if (f.tool === 'signature') {
        signaturesBytes += bytes;
      } else if (f.tool === 'compressor') {
        compressorBytes += bytes;
      } else if (f.tool === 'pdf') {
        pdfBytes += bytes;
      }
    }

    const total = storageStats.totalBytes || 1;
    return {
      photos: { bytes: photosBytes, formatted: formatFileSize(photosBytes), pct: Math.max(0, (photosBytes / total) * 100) },
      pdf: { bytes: pdfBytes, formatted: formatFileSize(pdfBytes), pct: Math.max(0, (pdfBytes / total) * 100) },
      signatures: { bytes: signaturesBytes, formatted: formatFileSize(signaturesBytes), pct: Math.max(0, (signaturesBytes / total) * 100) },
      compressor: { bytes: compressorBytes, formatted: formatFileSize(compressorBytes), pct: Math.max(0, (compressorBytes / total) * 100) },
    };
  }, [recentFiles, storageStats.totalBytes]);

  const processedList = useMemo(() => {
    let result = recentFiles.filter((item) => {
      if (activeFilter !== 'all') {
        if (activeFilter === 'photo' && !(item.tool === 'photo' || item.tool === 'passport')) return false;
        if (activeFilter === 'pdf' && item.tool !== 'pdf' && item.format !== 'pdf') return false;
        if (activeFilter === 'signature' && item.tool !== 'signature') return false;
        if (activeFilter === 'compressor' && item.tool !== 'compressor') return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return item.fileName.toLowerCase().includes(q);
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
          return a.fileName.localeCompare(b.fileName);
        case 'date_desc':
        default:
          return (b.createdAt || 0) - (a.createdAt || 0);
      }
    });

    return result;
  }, [recentFiles, activeFilter, searchQuery, sortOption]);

  const toggleSelectId = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === processedList.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(processedList.map((f) => f.id)));
    }
  };

  const handleBatchDelete = () => {
    if (selectedIds.size === 0) return;
    Alert.alert(
      'Delete Selected Files',
      `Permanently delete ${selectedIds.size} selected documents?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            for (const id of selectedIds) {
              await removeRecentFile(id);
            }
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
      `Delete "${fileName}" from FormFit?`,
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

  const isImageFormat = (fmt) => {
    const f = (fmt || '').toLowerCase();
    return f === 'jpg' || f === 'jpeg' || f === 'png' || f === 'webp';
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

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Editorial Header */}
      <Header
        title="Documents"
        subtitle="Your saved exports"
        showBack
        rightAction={
          recentFiles.length > 0 ? (
            <View style={styles.headerRightActions}>
              <TouchableOpacity
                onPress={() => setIsSortModalOpen(true)}
                style={[styles.headerIconBtn, { backgroundColor: theme.surfaceSubtle }]}
                activeOpacity={0.75}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="filter-outline" size={17} color={theme.text} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setIsMultiSelect((prev) => !prev);
                  setSelectedIds(new Set());
                }}
                style={[
                  styles.selectPillBtn,
                  {
                    backgroundColor: isMultiSelect ? theme.primary : theme.surfaceSubtle,
                    borderColor: isMultiSelect ? theme.primary : theme.border,
                  },
                ]}
                activeOpacity={0.75}
              >
                <Text style={[styles.selectPillText, { color: isMultiSelect ? '#FFFFFF' : theme.text }]}>
                  {isMultiSelect ? 'Done' : 'Select'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null
        }
      />

      {/* Pill Search Bar */}
      <View style={styles.searchWrapper}>
        <View style={[styles.searchPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Ionicons name="search-outline" size={17} color={theme.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search documents by name..."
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
        {/* Storage Health & Vault Card */}
        <View style={[styles.storageCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
          <View style={styles.storageHeaderRow}>
            <View>
              <Text style={[styles.storageCardLabel, { color: theme.textMuted }]}>LOCAL STORAGE OCCUPIED</Text>
              <Text style={[styles.storageBigNumber, { color: theme.text }]}>
                {storageStats.totalFormatted || '0 B'}{' '}
                <Text style={[styles.storageSubText, { color: theme.textSecondary }]}>in FormFit vault</Text>
              </Text>
            </View>
            <View style={[styles.storageShieldBadge, { backgroundColor: theme.surfaceSubtle }]}>
              <Ionicons name="shield-checkmark" size={12} color={theme.success} />
              <Text style={[styles.storageShieldText, { color: theme.textSecondary }]}>Private</Text>
            </View>
          </View>

          {/* Segmented Linear Progress Track */}
          <View style={[styles.progressBarTrack, { backgroundColor: theme.surfaceSubtle }]}>
            {storageBreakdown.photos.pct > 0 && (
              <View style={[styles.progressSlice, { backgroundColor: '#4F46E5', width: `${storageBreakdown.photos.pct}%` }]} />
            )}
            {storageBreakdown.pdf.pct > 0 && (
              <View style={[styles.progressSlice, { backgroundColor: '#E11D48', width: `${storageBreakdown.pdf.pct}%` }]} />
            )}
            {storageBreakdown.signatures.pct > 0 && (
              <View style={[styles.progressSlice, { backgroundColor: '#059669', width: `${storageBreakdown.signatures.pct}%` }]} />
            )}
            {storageBreakdown.compressor.pct > 0 && (
              <View style={[styles.progressSlice, { backgroundColor: '#D97706', width: `${storageBreakdown.compressor.pct}%` }]} />
            )}
          </View>

          {/* Category Legend Row */}
          <View style={styles.legendContainer}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#4F46E5' }]} />
              <Text style={[styles.legendLabel, { color: theme.textSecondary }]}>Photos</Text>
              <Text style={[styles.legendValue, { color: theme.text }]}>{storageBreakdown.photos.formatted}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#E11D48' }]} />
              <Text style={[styles.legendLabel, { color: theme.textSecondary }]}>PDFs</Text>
              <Text style={[styles.legendValue, { color: theme.text }]}>{storageBreakdown.pdf.formatted}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#059669' }]} />
              <Text style={[styles.legendLabel, { color: theme.textSecondary }]}>Signatures</Text>
              <Text style={[styles.legendValue, { color: theme.text }]}>{storageBreakdown.signatures.formatted}</Text>
            </View>
          </View>
        </View>

        {/* Categories / Filter Chips */}
        <View style={styles.filterSection}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
            {FILTERS.map((f) => {
              const isActive = activeFilter === f.id;
              return (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => setActiveFilter(f.id)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: isActive ? theme.primary : theme.surface,
                      borderColor: isActive ? theme.primary : theme.border,
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.filterChipText, { color: isActive ? '#FFFFFF' : theme.textSecondary }]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Multi-Select Action Bar */}
        {isMultiSelect && (
          <View style={[styles.multiSelectBar, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
            <TouchableOpacity onPress={handleSelectAll} style={styles.selectAllRow}>
              <Ionicons
                name={selectedIds.size === processedList.length ? 'checkbox' : 'square-outline'}
                size={17}
                color={theme.primary}
              />
              <Text style={[styles.selectAllText, { color: theme.text }]}>
                {selectedIds.size === processedList.length ? 'Deselect All' : 'Select All'} ({selectedIds.size})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleBatchDelete}
              disabled={selectedIds.size === 0}
              style={[styles.batchDeleteBtn, { opacity: selectedIds.size > 0 ? 1 : 0.4 }]}
            >
              <Ionicons name="trash-outline" size={15} color="#DC2626" />
              <Text style={styles.batchDeleteText}>Delete ({selectedIds.size})</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Files List Header */}
        <View style={styles.listHeaderRow}>
          <Text style={[styles.listHeaderOverline, { color: theme.textMuted }]}>
            {processedList.length} {processedList.length === 1 ? 'DOCUMENT' : 'DOCUMENTS'}
          </Text>
          <Text style={[styles.sortReadout, { color: theme.textSecondary }]}>
            Sorted by {SORT_OPTIONS.find((s) => s.id === sortOption)?.label}
          </Text>
        </View>

        {/* Files Tabular List */}
        {processedList.length === 0 ? (
          <View style={[styles.emptyContainer, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={[styles.emptyIconCircle, { backgroundColor: theme.surfaceSubtle }]}>
              <Ionicons name="folder-open-outline" size={32} color={theme.textMuted} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No documents found</Text>
            <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              {searchQuery.trim()
                ? `No documents matching "${searchQuery}".`
                : 'Processed photos, signatures, and converted PDFs will appear here.'}
            </Text>
          </View>
        ) : (
          processedList.map((item) => {
            const isImg = isImageFormat(item.format);
            const isPdf = item.format === 'pdf';
            const isDocx = item.format === 'docx';
            const isSelected = selectedIds.has(item.id);

            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.75}
                onPress={() => {
                  if (isMultiSelect) {
                    toggleSelectId(item.id);
                  } else {
                    handleOpenFile(item);
                  }
                }}
                style={[
                  styles.fileRowCard,
                  { backgroundColor: theme.surface, borderColor: theme.cardBorder },
                  isSelected && { borderColor: theme.primary, borderWidth: 1.5 },
                ]}
              >
                {/* Multi-select checkbox */}
                {isMultiSelect && (
                  <View style={styles.checkboxBox}>
                    <Ionicons
                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={isSelected ? theme.primary : theme.textMuted}
                    />
                  </View>
                )}

                {/* File Thumbnail or Crisp Format Badge */}
                {isImg ? (
                  <Image source={{ uri: item.uri }} style={styles.rowThumbnail} resizeMode="cover" />
                ) : (
                  <View
                    style={[
                      styles.rowFormatBadge,
                      { backgroundColor: isPdf ? '#FFE4E6' : isDocx ? '#DBEAFE' : theme.surfaceSubtle },
                    ]}
                  >
                    <Text
                      style={[
                        styles.rowFormatText,
                        { color: isPdf ? '#E11D48' : isDocx ? '#2563EB' : theme.textSecondary },
                      ]}
                    >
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
                  </View>
                </View>

                {/* Right Action Icons: Direct Eye View + 3-Dot Sheet Menu */}
                {!isMultiSelect && (
                  <View style={styles.rowActionsRight}>
                    {isPdf && (
                      <TouchableOpacity
                        onPress={() => handleOpenFile(item)}
                        style={[styles.rowIconBtn, { backgroundColor: theme.surfaceSubtle }]}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="eye-outline" size={16} color={theme.primary} />
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      onPress={() => setActionSheetItem(item)}
                      style={[styles.rowIconBtn, { backgroundColor: theme.surfaceSubtle }]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={15} color={theme.textMuted} />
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
                    setSortOption(opt.id);
                    setIsSortModalOpen(false);
                  }}
                  style={[styles.sortModalRow, isPicked && { backgroundColor: theme.surfaceSubtle }]}
                >
                  <Text style={[styles.sortModalLabel, { color: isPicked ? theme.primary : theme.text }]}>
                    {opt.label}
                  </Text>
                  {isPicked && <Ionicons name="checkmark" size={17} color={theme.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Action Bottom Sheet */}
      {renaming && <Modal visible transparent onRequestClose={()=>setRenaming(null)}>
        <View style={[styles.modalBackdrop,{justifyContent:'center',padding:20}]}>
          <View style={{backgroundColor:theme.surface,padding:20,borderRadius:20,gap:16,width:'100%'}}>
            <Text style={{color:theme.text,fontWeight:'700'}}>Rename · extension stays the same</Text>
            <TextInput value={newName} onChangeText={setNewName} autoFocus maxLength={72}
              style={{color:theme.text,padding:12,backgroundColor:theme.surfaceSubtle,borderRadius:10}}/>
            <TouchableOpacity disabled={renamingBusy} onPress={async()=>{
              setRenamingBusy(true);
              try {await renameExport(renaming,newName);setRenaming(null);}
              catch(e){ Alert.alert('Rename failed',e.message); }
              finally{setRenamingBusy(false);}
            }}><Text style={{color:theme.primary,padding:8}}>Save name</Text></TouchableOpacity>
            <TouchableOpacity disabled={renamingBusy} onPress={()=>setRenaming(null)}><Text style={{color:theme.text,padding:8}}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>}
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
              <View style={styles.actionSheetHeader}>
                <Text style={[styles.actionSheetTitle, { color: theme.text }]} numberOfLines={1}>
                  {actionSheetItem.fileName}
                </Text>
                <Text style={[styles.actionSheetSub, { color: theme.textSecondary }]}>
                  {actionSheetItem.sizeFormatted} • {actionSheetItem.format?.toUpperCase()}
                </Text>
              </View>

              <TouchableOpacity style={styles.actionSheetRow} onPress={()=>{
                setNewName(actionSheetItem.fileName.replace(/\.[^.]+$/,''));
                setRenaming(actionSheetItem);setActionSheetItem(null);
              }}>
                <Ionicons name="pencil-outline" size={18} color={theme.primary}/>
                <Text style={[styles.actionSheetRowText,{color:theme.text,marginLeft:16}]}>Rename file</Text>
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
                  <Ionicons name="eye-outline" size={18} color={theme.primary} />
                </View>
                <View style={styles.sheetActionCol}>
                  <Text style={[styles.actionSheetRowText, { color: theme.text }]}>
                    {actionSheetItem.format === 'pdf' ? 'View & Read PDF' : 'View Image'}
                  </Text>
                  <Text style={[styles.actionSheetRowDesc, { color: theme.textSecondary }]}>
                    Open in built-in reader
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
                  <Text style={[styles.actionSheetRowText, { color: theme.text }]}>Share or Export</Text>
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
                <View style={[styles.actionSheetIcon, { backgroundColor: 'rgba(220, 38, 38, 0.1)' }]}>
                  <Ionicons name="trash-outline" size={18} color="#DC2626" />
                </View>
                <View style={styles.sheetActionCol}>
                  <Text style={[styles.actionSheetRowText, { color: '#DC2626' }]}>Delete File</Text>
                  <Text style={[styles.actionSheetRowDesc, { color: theme.textSecondary }]}>
                    Remove permanently from device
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
            <View style={styles.imageModalTopBar}>
              <Text style={styles.imageModalTitle} numberOfLines={1}>
                {photoPreviewItem.fileName}
              </Text>
              <TouchableOpacity onPress={() => setPhotoPreviewItem(null)} style={styles.imageModalCloseBtn}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <Image
              source={{ uri: photoPreviewItem.uri }}
              style={styles.fullScreenImage}
              resizeMode="contain"
            />

            <View style={styles.imageModalBottomBar}>
              <TouchableOpacity
                style={styles.imageModalShareBtn}
                onPress={() => handleShareOrDownload(photoPreviewItem)}
              >
                <Ionicons name="share-social" size={17} color="#FFFFFF" />
                <Text style={styles.imageModalShareText}>Share or Export</Text>
              </TouchableOpacity>
            </View>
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
    gap: 8,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectPillBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  selectPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  searchWrapper: {
    paddingHorizontal: 16,
    paddingTop: 8,
    marginBottom: 10,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    height: '100%',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 36,
  },

  // Storage card
  storageCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
    ...shadows.subtle,
  },
  storageHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  storageCardLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  storageBigNumber: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  storageSubText: {
    fontSize: 12,
    fontWeight: '500',
  },
  storageShieldBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  storageShieldText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressSlice: {
    height: '100%',
  },
  legendContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  legendValue: {
    fontSize: 11,
    fontWeight: '700',
  },

  // Filters
  filterSection: {
    marginBottom: 12,
  },
  filterScroll: {
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 11.5,
    fontWeight: '600',
  },

  // Multi select bar
  multiSelectBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  selectAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  selectAllText: {
    fontSize: 12,
    fontWeight: '600',
  },
  batchDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  batchDeleteText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },

  // List header
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    marginTop: 4,
  },
  listHeaderOverline: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  sortReadout: {
    fontSize: 11,
    fontWeight: '500',
  },

  // Empty state
  emptyContainer: {
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 3,
  },
  emptySubtitle: {
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 20,
  },

  // Rows
  fileRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    ...shadows.subtle,
  },
  checkboxBox: {
    marginRight: 8,
  },
  rowThumbnail: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  rowFormatBadge: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowFormatText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  rowTextCol: {
    flex: 1,
    marginLeft: 10,
  },
  rowFileName: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 2,
  },
  rowMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rowFileSize: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  rowMetaDot: {
    fontSize: 9,
  },
  rowFileDate: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  rowActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Modals & Sheets
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sortModalBox: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  sortModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },
  sortModalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  sortModalLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  actionSheetBox: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  actionSheetHeader: {
    marginBottom: 10,
  },
  actionSheetTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  actionSheetSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  actionSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  actionSheetIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  sheetActionCol: {
    flex: 1,
  },
  actionSheetRowText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  actionSheetRowDesc: {
    fontSize: 11,
    marginTop: 1,
  },

  // Fullscreen Photo Modal
  imageModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    justifyContent: 'space-between',
  },
  imageModalTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 16,
  },
  imageModalTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    flex: 1,
  },
  imageModalCloseBtn: {
    padding: 6,
    marginLeft: 10,
  },
  fullScreenImage: {
    flex: 1,
    width: '100%',
  },
  imageModalBottomBar: {
    paddingHorizontal: 20,
    paddingBottom: 36,
    paddingTop: 16,
    alignItems: 'center',
  },
  imageModalShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#4F46E5',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  imageModalShareText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
