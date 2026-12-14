import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import { convertPdfToDocxApi } from '../../src/services/api';
import { inspectPdfDocument } from '../../src/services/pdfEngine';
import { shareFile } from '../../src/utils/fileUtils';
import { formatFileSize } from '../../src/utils/unitConverter';
import { trackOperation, showRewardedAd } from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import ConversionProgress from '../../src/components/conversion/ConversionProgress';
import ConversionLimitations from '../../src/components/conversion/ConversionLimitations';
import BannerAdView from '../../src/components/ads/BannerAdView';
import { radius, spacing } from '../../src/theme';

export default function PdfToDocxScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { addRecentFile } = useStorage();
  const { isPremium } = usePremium();

  const [selectedFile, setSelectedFile] = useState(null);
  const [pageCount, setPageCount] = useState(null);
  const [preserveFormatting, setPreserveFormatting] = useState(true);
  const [isConverting, setIsConverting] = useState(false);
  const [conversionProgress, setConversionProgress] = useState(null);
  const [conversionResult, setConversionResult] = useState(null);

  useEffect(() => {
    const incomingUri = typeof params?.uri === 'string' ? params.uri : '';
    const incomingName = typeof params?.name === 'string' ? params.name : 'Document.pdf';
    if (!incomingUri) return;

    let active = true;
    (async () => {
      try {
        const inspected = await inspectPdfDocument(incomingUri);
        if (!active) return;
        setSelectedFile({
          uri: incomingUri,
          name: incomingName,
          sizeBytes: inspected.sizeBytes || 0,
          sizeFormatted: inspected.sizeFormatted || 'Saved',
        });
        setPageCount(inspected.pageCount || null);
        setConversionResult(null);
      } catch (err) {
        console.warn('Preload PDF for DOCX conversion error:', err?.message);
      }
    })();

    return () => {
      active = false;
    };
  }, [params?.uri, params?.name]);

  const handlePickPdf = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (!res.canceled && res.assets && res.assets.length > 0) {
        const file = res.assets[0];
        setSelectedFile({
          uri: file.uri,
          name: file.name,
          sizeBytes: file.size || 0,
          sizeFormatted: formatFileSize(file.size || 0),
        });
        setConversionResult(null);

        try {
          const inspected = await inspectPdfDocument(file.uri);
          setPageCount(inspected.pageCount);
        } catch {
          setPageCount(null);
        }
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    }
  };

  const handleConvert = async () => {
    if (!selectedFile) {
      Alert.alert('No File', 'Please select a PDF file first.');
      return;
    }

    try {
      setIsConverting(true);
      setConversionProgress({ stage: 'uploading', message: 'Uploading PDF securely...' });

      const result = await convertPdfToDocxApi({
        fileUri: selectedFile.uri,
        fileName: selectedFile.name,
        preserveFormatting,
        onProgress: (progress) => {
          setConversionProgress(progress);
        },
      });

      setConversionResult(result);
      setConversionProgress(null);

      await addRecentFile({
        fileName: result.fileName,
        uri: result.uri,
        tool: 'pdf-to-docx',
        sizeBytes: result.sizeBytes,
        sizeFormatted: result.sizeFormatted,
        format: 'docx',
      });

      const op = await trackOperation(null, 'pdf_to_docx');
      if (op?.limitExceeded && !isPremium) {
        Alert.alert(
          'Daily Free Limit Reached',
          'Watch a short video ad for 1 hour unlimited exports or upgrade to FormFit Pro.',
          [
            { text: 'OK', style: 'cancel' },
            { text: 'Watch Ad', onPress: () => showRewardedAd() },
            { text: 'Go Pro', onPress: () => router.push('/premium') },
          ]
        );
      } else {
        Alert.alert(
          'Conversion Complete',
          `Converted to Word (.docx) in ${Math.max(1, Math.round((result.conversionTimeMs || 1000) / 1000))}s.`,
          [
            { text: 'View in My Files', onPress: () => router.push('/(tabs)/files') },
            { text: 'Done', style: 'cancel' },
          ]
        );
      }
    } catch (err) {
      setConversionProgress(null);
      Alert.alert('Conversion Failed', err.message || 'Unable to convert document.');
    } finally {
      setIsConverting(false);
    }
  };

  const handleShareDocx = async (savePrompt = false) => {
    if (!conversionResult) return;
    try {
      await shareFile(
        conversionResult.uri,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        savePrompt ? `Save ${conversionResult.fileName}` : `Share ${conversionResult.fileName}`
      );
    } catch (err) {
      Alert.alert('Action Failed', err.message);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="PDF to Word"
        subtitle="Convert PDF to .docx"
        showBack
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!selectedFile ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={[styles.emptyIconBox, { backgroundColor: '#DBEAFE' }]}>
              <Ionicons name="swap-horizontal" size={32} color="#2563EB" />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Choose a PDF</Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Max {isPremium ? '100 MB · 150 pages' : '25 MB · 50 pages'} · Auto-deleted after export
            </Text>

            <TouchableOpacity
              onPress={handlePickPdf}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              activeOpacity={0.85}
            >
              <Ionicons name="folder-open-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Choose PDF Document</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            <Card>
              <View style={styles.fileRow}>
                <View style={[styles.fileIconBox, { backgroundColor: '#FFE4E6' }]}>
                  <Ionicons name="document-text" size={24} color="#E11D48" />
                </View>
                <View style={styles.fileInfoCol}>
                  <Text style={[styles.fileName, { color: theme.text }]} numberOfLines={1}>
                    {selectedFile.name}
                  </Text>
                  <Text style={[styles.fileMeta, { color: theme.textSecondary }]}>
                    {selectedFile.sizeFormatted}
                    {pageCount ? ` • ${pageCount} ${pageCount === 1 ? 'Page' : 'Pages'}` : ''}
                  </Text>
                </View>
                <TouchableOpacity onPress={handlePickPdf} style={styles.changeBtn}>
                  <Text style={[styles.changeBtnText, { color: theme.primary }]}>Change</Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.optionsBox, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
                <View style={styles.optionRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.optionTitle, { color: theme.text }]}>Preserve Paragraph Flow</Text>
                    <Text style={[styles.optionSub, { color: theme.textSecondary }]}>
                      Retain headings, paragraph breaks & reading structure
                    </Text>
                  </View>
                  <Switch
                    value={preserveFormatting}
                    onValueChange={setPreserveFormatting}
                    trackColor={{ false: theme.border, true: theme.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              {isConverting && conversionProgress ? (
                <ConversionProgress progress={conversionProgress} theme={theme} />
              ) : (
                <TouchableOpacity
                  onPress={handleConvert}
                  disabled={isConverting}
                  style={[styles.convertBtn, { backgroundColor: theme.primary }]}
                  activeOpacity={0.88}
                >
                  {isConverting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="swap-horizontal" size={18} color="#FFFFFF" />
                      <Text style={styles.convertBtnText}>Convert to Word (.docx)</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </Card>

            {conversionResult && (
              <Card style={[styles.resultCard, { borderColor: theme.success }]}>
                <View style={styles.resultHeader}>
                  <View style={[styles.resultCheckBox, { backgroundColor: theme.successBg }]}>
                    <Ionicons name="checkmark" size={18} color={theme.success} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>DOCX Document Ready</Text>
                    <Text style={[styles.resultSub, { color: theme.textSecondary }]}>
                      Compatible with Word, Google Docs & LibreOffice
                    </Text>
                  </View>
                </View>

                <View style={[styles.outputFileRow, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
                  <View style={[styles.outputIconBox, { backgroundColor: '#DBEAFE' }]}>
                    <Ionicons name="document" size={20} color="#2563EB" />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.outputFileName, { color: theme.text }]} numberOfLines={1}>
                      {conversionResult.fileName}
                    </Text>
                    <Text style={[styles.outputFileMeta, { color: theme.textSecondary }]}>
                      {conversionResult.sizeFormatted} • Editable Word Document
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() =>
                    router.push({
                      pathname: '/studio/pdf-viewer',
                      params: {
                        uri: conversionResult.uri,
                        name: conversionResult.fileName || 'Converted Document.docx',
                      },
                    })
                  }
                  style={[styles.saveBtn, { backgroundColor: '#2563EB', marginBottom: 10 }]}
                  activeOpacity={0.85}
                >
                  <Ionicons name="eye-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.saveBtnText}>Open in Document Viewer</Text>
                </TouchableOpacity>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    onPress={() => handleShareDocx(true)}
                    style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>Save to Device</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleShareDocx(false)}
                    style={[styles.shareBtn, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="share-social-outline" size={17} color={theme.text} />
                    <Text style={[styles.shareBtnText, { color: theme.text }]}>Share</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  onPress={() => router.push('/(tabs)/files')}
                  style={styles.viewInFilesBtn}
                >
                  <Text style={[styles.viewInFilesText, { color: theme.primary }]}>Open in My Files →</Text>
                </TouchableOpacity>
              </Card>
            )}
          </View>
        )}

        <ConversionLimitations theme={theme} type="pdf-to-docx" />
      </ScrollView>

      <BannerAdView />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 32,
  },
  privacyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: 14,
    gap: 10,
  },
  privacyIconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyTextCol: {
    flex: 1,
  },
  privacyTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  privacyDesc: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  emptyCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 36,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  emptyIconBox: {
    width: 68,
    height: 68,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: radius.md,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fileIconBox: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileInfoCol: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  fileName: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  fileMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  changeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  changeBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  optionsBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 12,
    marginTop: 14,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  optionSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  convertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radius.md,
    marginTop: 16,
  },
  convertBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  resultCard: {
    marginTop: 14,
    borderWidth: 1.2,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  resultCheckBox: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  resultSub: {
    fontSize: 12,
    marginTop: 1,
  },
  outputFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: 14,
  },
  outputIconBox: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outputFileName: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  outputFileMeta: {
    fontSize: 11.5,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  saveBtn: {
    flex: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  shareBtn: {
    flex: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  shareBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  viewInFilesBtn: {
    alignItems: 'center',
    paddingTop: 12,
  },
  viewInFilesText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
