import { showSaved } from '../../src/services/downloads';
import { BACKEND_URL } from '../../src/config/api';
import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  FlatList,
  Image,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { convertImagesToPdf } from '../../src/services/pdfEngine';
import { saveExportedFile, shareFile } from '../../src/utils/fileUtils';
import Header from '../../src/components/common/Header';
import { shadows } from '../../src/theme';

export default function PdfStudioScreen() {
  const { theme } = useTheme();
  const { addRecentFile, downloadFile, autoDownload } = useStorage();
  const router = useRouter();

  const [selectedImages, setSelectedImages] = useState([]);
  const [pageSize, setPageSize] = useState('A4'); // 'A4' | 'Letter'
  const [orientation, setOrientation] = useState('portrait'); // 'portrait' | 'landscape'
  const [marginMm, setMarginMm] = useState(10);
  const operation = useRef(null);
  const [busy, setBusy] = useState(null);
  const [page, setPage] = useState(0);
  const isGenerating = busy === 'generate';
  const scroll = useRef(null);
  const start = task => {
    if (operation.current) return false;
    operation.current = task;
    setBusy(task);
    return true;
  };
  const finish = () => {
    operation.current = null;
    setBusy(null);
  };
  const [generatedPdf, setGeneratedPdf] = useState(null);

  const handlePickImages = async () => {
    if (!start('pick')) return;
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Gallery access is needed to select documents.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.9,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setSelectedImages((prev) => [...prev, ...result.assets]);
        setGeneratedPdf(null);
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    } finally {
      finish();
    }
  };

  const handleRemoveImage = (index) => {
    if (operation.current) return;
    setSelectedImages((prev) => prev.filter((_, i) => i !== index));
    setGeneratedPdf(null);
  };

  const handleMovePage = (index, direction) => {
    if (operation.current) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= selectedImages.length) return;

    setSelectedImages((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy;
    });
    setGeneratedPdf(null);
  };

  const handleGeneratePdf = async () => {
    if (selectedImages.length === 0) {
      Alert.alert('No Images', 'Please add at least one photo or scan to build a PDF.');
      return;
    }

    if (!start('generate')) return;
    try {
      setGeneratedPdf(null);
      setPage(0);
      const result = await convertImagesToPdf({
        images: selectedImages,
        onProgress: current => setPage(current),
        pageSize,
        orientation,
        marginMm,
        compressQuality: 0.85,
      });

      setGeneratedPdf(result);
    } catch (err) {
      Alert.alert('PDF Generation Failed', err.message || 'Unable to build PDF.');
    } finally {
      finish();
    }
  };

  const handleSaveAndShare = async (doShare = false) => {
    if (!generatedPdf || !start(doShare ? 'share' : 'save')) return;

    try {
      const saved = await saveExportedFile(generatedPdf.uri, 'docsahayak_doc', 'pdf');

      const entry = await addRecentFile({
        shareOnly: doShare,
        fileName: saved.fileName,
        uri: saved.uri,
        tool: 'pdf',
        sizeBytes: saved.sizeBytes,
        sizeFormatted: saved.sizeFormatted,
        format: 'pdf',
      });

      if (doShare) {
        await shareFile(saved.uri, 'application/pdf', 'Share PDF Document');
      } else {
        showSaved(entry, router, downloadFile);
      }

    } catch (err) {
      Alert.alert('Save Failed', err.message);
    } finally {
      finish();
    }
  };

  const handleViewPdf = () => {
    if (!generatedPdf) return;
    router.push({
      pathname: '/studio/pdf-viewer',
      params: {
        uri: generatedPdf.uri,
        name: generatedPdf.fileName || 'Generated Document.pdf',
      },
    });
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Editorial Header */}
      <Header
        hasConversionInput={selectedImages.length > 0}
        title="PDF tools"
        subtitle="Create, convert and organize PDFs"
        showBack
      />

      <ScrollView ref={scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.toolsGrid}>
          {/* 1. Photos to PDF */}
          <TouchableOpacity
            disabled={!!busy} onPress={handlePickImages}
            activeOpacity={0.85}
            style={[
              styles.toolCard,
              { backgroundColor: theme.surface, borderColor: theme.primary, borderWidth: 1.5 },
            ]}
          >
            <View style={[styles.toolIconBox, { backgroundColor: '#FFE4E6' }]}>
              <Ionicons name="images" size={20} color="#E11D48" />
            </View>
            <Text style={[styles.toolTitle, { color: theme.text }]}>Photos to PDF</Text>
            <Text style={[styles.toolSub, { color: theme.textSecondary }]}>Choose photos</Text>
          </TouchableOpacity>

          {!!BACKEND_URL && (<>
          <TouchableOpacity
            onPress={() => router.push('/studio/pdf-to-docx')}
            activeOpacity={0.85}
            style={[styles.toolCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}
          >
            <View style={[styles.toolIconBox, { backgroundColor: '#DBEAFE' }]}>
              <Ionicons name="swap-horizontal" size={20} color="#2563EB" />
            </View>
            <Text style={[styles.toolTitle, { color: theme.text }]}>PDF to Word</Text>
            <Text style={[styles.toolSub, { color: theme.textSecondary }]}>Online · upload</Text>
          </TouchableOpacity>

          {/* 3. Word to PDF */}
          <TouchableOpacity
            onPress={() => router.push('/studio/docx-to-pdf')}
            activeOpacity={0.85}
            style={[styles.toolCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}
          >
            <View style={[styles.toolIconBox, { backgroundColor: '#FFEDD5' }]}>
              <Ionicons name="document-text" size={20} color="#EA580C" />
            </View>
            <Text style={[styles.toolTitle, { color: theme.text }]}>Word to PDF</Text>
            <Text style={[styles.toolSub, { color: theme.textSecondary }]}>Online · upload</Text>
          </TouchableOpacity>

          </>)}

          {/* Merge PDF */}
          <TouchableOpacity
            onPress={() => router.push('/studio/pdf-merge')}
            activeOpacity={0.85}
            style={[styles.toolCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}
          >
            <View style={[styles.toolIconBox, { backgroundColor: '#E0E7FF' }]}>
              <Ionicons name="layers" size={20} color="#4F46E5" />
            </View>
            <Text style={[styles.toolTitle, { color: theme.text }]}>Merge PDFs</Text>
            <Text style={[styles.toolSub, { color: theme.textSecondary }]}>Combine files</Text>
          </TouchableOpacity>

          {/* 5. Split PDF */}
          <TouchableOpacity
            onPress={() => router.push('/studio/pdf-split')}
            activeOpacity={0.85}
            style={[styles.toolCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}
          >
            <View style={[styles.toolIconBox, { backgroundColor: '#CFFAFE' }]}>
              <Ionicons name="cut" size={20} color="#0891B2" />
            </View>
            <Text style={[styles.toolTitle, { color: theme.text }]}>Split PDF</Text>
            <Text style={[styles.toolSub, { color: theme.textSecondary }]}>Extract pages</Text>
          </TouchableOpacity>

          {/* 6. Compress PDF */}
          <TouchableOpacity
            onPress={() => router.push('/studio/pdf-compress')}
            activeOpacity={0.85}
            style={[styles.toolCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}
          >
            <View style={[styles.toolIconBox, { backgroundColor: '#D1FAE5' }]}>
              <Ionicons name="contract" size={20} color="#059669" />
            </View>
            <Text style={[styles.toolTitle, { color: theme.text }]}>Compress PDF</Text>
            <Text style={[styles.toolSub, { color: theme.textSecondary }]}>Reduce file size</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitleText, { color: theme.text }]}>
            Photos to PDF ({selectedImages.length})
          </Text>
          {selectedImages.length > 0 && (
            <TouchableOpacity disabled={!!busy} onPress={handlePickImages} style={styles.addMoreBtn}>
              <Ionicons name="add" size={15} color={theme.primary} />
              <Text style={[styles.addMoreText, { color: theme.primary }]}>Add photos</Text>
            </TouchableOpacity>
          )}
        </View>

        {selectedImages.length === 0 ? (
          <View style={[styles.dropZoneCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={[styles.dropZoneIconBox, { backgroundColor: theme.badgeBg }]}>
              <Ionicons name="images-outline" size={30} color={theme.primary} />
            </View>
            <Text style={[styles.dropZoneTitle, { color: theme.text }]}>Create a PDF from photos</Text>
            <Text style={[styles.dropZoneSubtitle, { color: theme.textSecondary }]}>
              Choose photos, arrange the pages and set margins.
            </Text>

            <TouchableOpacity
              disabled={!!busy} onPress={handlePickImages}
              style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.primaryActionBtnText}>Choose photos</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            {/* Pages Horizontal Reel */}
            <FlatList
              data={selectedImages}
              horizontal
              initialNumToRender={4}
              maxToRenderPerBatch={4}
              windowSize={5}
              keyExtractor={(item, index) => String(index)}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.pagesScrollReel}
              renderItem={({ item: img, index: idx }) => (
                <View
                  style={[styles.pageReelCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}
                >
                  <Image resizeMethod="resize" source={{ uri: img.uri }} style={styles.pageThumb} resizeMode="cover" />
                  <View style={styles.pageNumberBadge}>
                    <Text style={styles.pageNumberText}>Page {idx + 1}</Text>
                  </View>
                  <View style={styles.pageControlsRow}>
                    <TouchableOpacity
                      accessibilityRole="button" accessibilityLabel={`Move page ${idx + 1} earlier`}
                      onPress={() => handleMovePage(idx, -1)}
                      disabled={!!busy || idx === 0}
                      style={[styles.pageMoveBtn, idx === 0 && { opacity: 0.3 }]}
                    >
                      <Ionicons name="arrow-back" size={17} color={theme.text} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button" accessibilityLabel={`Remove page ${idx + 1}`}
                      disabled={!!busy} onPress={() => handleRemoveImage(idx)}
                      style={styles.pageMoveBtn}
                    >
                      <Ionicons name="trash-outline" size={17} color={theme.danger} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button" accessibilityLabel={`Move page ${idx + 1} later`}
                      onPress={() => handleMovePage(idx, 1)}
                      disabled={!!busy || idx === selectedImages.length - 1}
                      style={[styles.pageMoveBtn, idx === selectedImages.length - 1 && { opacity: 0.3 }]}
                    >
                      <Ionicons name="arrow-forward" size={17} color={theme.text} />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            />

            {/* Layout Configuration Card */}
            <View style={[styles.settingsCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
              <Text style={[styles.settingsCardTitle, { color: theme.text }]}>Page setup</Text>

              {/* Page Size Segment */}
              <View style={styles.settingRow}>
                <Text style={[styles.settingLabel, { color: theme.textSecondary }]}>Paper size</Text>
                <View style={[styles.segmentedGroup, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
                  {['A4', 'Letter'].map((sz) => (
                    <TouchableOpacity
                      key={sz}
                      accessibilityRole="radio" accessibilityState={{ checked: pageSize === sz }}
                      disabled={!!busy}
                      onPress={() => {
                        if (operation.current || pageSize === sz) return;
                        setPageSize(sz);
                        setGeneratedPdf(null);
                      }}
                      style={[
                        styles.segmentBtn,
                        pageSize === sz && [styles.segmentBtnActive, { backgroundColor: theme.primary }],
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentBtnText,
                          { color: pageSize === sz ? '#FFFFFF' : theme.textSecondary },
                        ]}
                      >
                        {sz}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Orientation Segment */}
              <View style={styles.settingRow}>
                <Text style={[styles.settingLabel, { color: theme.textSecondary }]}>Orientation</Text>
                <View style={[styles.segmentedGroup, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
                  {['portrait', 'landscape'].map((ori) => (
                    <TouchableOpacity
                      key={ori}
                      accessibilityRole="radio" accessibilityState={{ checked: orientation === ori }}
                      disabled={!!busy}
                      onPress={() => {
                        if (operation.current || orientation === ori) return;
                        setOrientation(ori);
                        setGeneratedPdf(null);
                      }}
                      style={[
                        styles.segmentBtn,
                        orientation === ori && [styles.segmentBtnActive, { backgroundColor: theme.primary }],
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentBtnText,
                          { color: orientation === ori ? '#FFFFFF' : theme.textSecondary },
                        ]}
                      >
                        {ori.charAt(0).toUpperCase() + ori.slice(1)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Margin Segment */}
              <View style={styles.settingRow}>
                <Text style={[styles.settingLabel, { color: theme.textSecondary }]}>Page Margin</Text>
                <View style={[styles.segmentedGroup, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
                  {[
                    { label: 'None', val: 0 },
                    { label: 'Normal (10mm)', val: 10 },
                    { label: 'Wide (20mm)', val: 20 },
                  ].map((m) => (
                    <TouchableOpacity
                      key={m.val}
                      accessibilityRole="radio" accessibilityState={{ checked: marginMm === m.val }}
                      disabled={!!busy}
                      onPress={() => {
                        if (operation.current || marginMm === m.val) return;
                        setMarginMm(m.val);
                        setGeneratedPdf(null);
                      }}
                      style={[
                        styles.segmentBtn,
                        marginMm === m.val && [styles.segmentBtnActive, { backgroundColor: theme.primary }],
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentBtnText,
                          { color: marginMm === m.val ? '#FFFFFF' : theme.textSecondary },
                        ]}
                      >
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Primary Generate Button */}
              <TouchableOpacity
                onPress={handleGeneratePdf}
                disabled={!!busy} accessibilityState={{ busy: isGenerating }}
                activeOpacity={0.88}
                style={[styles.primaryActionBtn, { backgroundColor: theme.primary, marginTop: 8 }]}
              >
                {isGenerating ? (
                  <View style={styles.btnRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.primaryActionBtnText}>{page ? `Processing page ${page} of ${selectedImages.length}…` : 'Preparing PDF…'}</Text>
                  </View>
                ) : (
                  <View style={styles.btnRow}>
                    <Ionicons name="document-text-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.primaryActionBtnText}>
                      Create PDF
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {/* Generated Output Card */}
            {generatedPdf && (
              <View onLayout={() => scroll.current?.scrollToEnd({ animated: false })} style={[styles.resultCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
                <View style={styles.resultHeader}>
                  <View style={[styles.checkIconBox, { backgroundColor: theme.successBg }]}>
                    <Ionicons name="checkmark-done" size={18} color={theme.success} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>PDF ready</Text>
                    <Text style={[styles.resultSubtitle, { color: theme.textSecondary }]}>
                      {generatedPdf.pageCount} {generatedPdf.pageCount === 1 ? 'page' : 'pages'} • {generatedPdf.sizeFormatted} • Offline
                    </Text>
                  </View>
                </View>

                {/* Primary Action: Read PDF In-App */}
                <TouchableOpacity
                  onPress={handleViewPdf}
                  activeOpacity={0.85}
                  style={[styles.viewPdfActionBtn, { backgroundColor: '#E11D48' }]}
                >
                  <Ionicons name="eye-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.viewPdfActionBtnText}>Preview PDF</Text>
                </TouchableOpacity>

                {/* Save & Share */}
                <View style={styles.actionButtonsRow}>
                  <TouchableOpacity
                    disabled={!!busy} onPress={() => handleSaveAndShare(false)}
                    activeOpacity={0.8}
                    style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                  >
                    <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>{busy === 'save' ? 'Saving…' : autoDownload ? 'Download' : 'Save in DocSahayak'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={!!busy} onPress={() => handleSaveAndShare(true)}
                    activeOpacity={0.8}
                    style={[styles.shareBtn, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}
                  >
                    <Ionicons name="share-social-outline" size={17} color={theme.text} />
                    <Text style={[styles.shareBtnText, { color: theme.text }]}>{busy === 'share' ? 'Sharing…' : 'Share'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 36,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionOverline: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  addMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  addMoreText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Tools grid
  toolsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  toolCard: {
    width: '48.5%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    ...shadows.subtle,
  },
  toolCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  toolIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
  },
  sectionTitleText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  toolTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  toolSub: {
    fontSize: 11.5,
  },

  // Drop zone
  dropZoneCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    ...shadows.subtle,
  },
  dropZoneIconBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  dropZoneTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  dropZoneSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 11,
    gap: 6,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  // Reel
  pagesScrollReel: {
    gap: 10,
    paddingBottom: 14,
  },
  pageReelCard: {
    width: 146,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    ...shadows.subtle,
  },
  pageThumb: {
    width: '100%',
    height: 130,
    backgroundColor: '#0F172A',
  },
  pageNumberBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  pageNumberText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
  pageControlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: 'rgba(0, 0, 0, 0.03)',
  },
  pageMoveBtn: {
    width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
  },

  // Settings Card
  settingsCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
    ...shadows.subtle,
  },
  settingsCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 12,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  settingLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  segmentedGroup: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  segmentBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  segmentBtnActive: {
    ...shadows.subtle,
  },
  segmentBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },

  // Result Card
  resultCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
    ...shadows.elevated,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  checkIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  resultSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  },
  viewPdfActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 10,
    gap: 6,
    marginBottom: 10,
  },
  viewPdfActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  saveBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 5,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  shareBtn: {
    flex: 0.8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 5,
  },
  shareBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
