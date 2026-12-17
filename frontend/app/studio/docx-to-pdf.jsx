import { locationLabel, openDownloads } from '../../src/services/downloads';
import { warmup } from '../../src/services/warmup';
import { confirmUpload } from '../../src/services/confirmUpload';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import { convertDocxToPdfApi } from '../../src/services/api';
import { readFileAsUint8Array, extractFileNameFromUri, shareFile } from '../../src/utils/fileUtils';
import { formatFileSize } from '../../src/utils/unitConverter';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import ConversionProgress from '../../src/components/conversion/ConversionProgress';
import ConversionLimitations from '../../src/components/conversion/ConversionLimitations';
import { radius, spacing } from '../../src/theme';

export default function DocxToPdfScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { addRecentFile } = useStorage();
  const { isPremium } = usePremium();

  const [selectedFile, setSelectedFile] = useState(null);
  const [isConverting, setIsConverting] = useState(false);
  const [conversionProgress, setConversionProgress] = useState(null);
  const [conversionResult, setConversionResult] = useState(null);

  useEffect(() => {
    const incomingUri = typeof params?.uri === 'string' ? params.uri : '';
    const incomingName =
      typeof params?.name === 'string' && params.name.trim()
        ? params.name.trim()
        : extractFileNameFromUri(incomingUri, 'Document.docx');
    if (!incomingUri) return;

    let active = true;
    (async () => {
      try {
        let sizeBytes = 0;
        try {
          const bytes = await readFileAsUint8Array(incomingUri, incomingName.toLowerCase().endsWith('.doc') ? '.doc' : '.docx');
          sizeBytes = bytes?.length || 0;
        } catch {}
        if (!active) return;
        setSelectedFile({
          uri: incomingUri,
          name: incomingName,
          sizeBytes,
          sizeFormatted: sizeBytes > 0 ? formatFileSize(sizeBytes) : 'Ready',
        });
        setConversionResult(null);
      } catch (err) {
        console.warn('Preload Word file error:', err?.message);
      }
    })();

    return () => {
      active = false;
    };
  }, [params?.uri, params?.name]);

  const handlePickDocx = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/msword',
          '*/*',
        ],
        copyToCacheDirectory: true,
      });

      if (!res.canceled && res.assets && res.assets.length > 0) {
        const file = res.assets[0];
        const lowerName = (file.name || '').toLowerCase();
        if (!lowerName.endsWith('.docx') && !lowerName.endsWith('.doc')) {
          Alert.alert('Invalid Format', 'Please select a Microsoft Word (.docx or .doc) document.');
          return;
        }

        setSelectedFile({
          uri: file.uri,
          name: file.name,
          sizeBytes: file.size || 0,
          sizeFormatted: formatFileSize(file.size || 0),
        });
        setConversionResult(null);
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    }
  };

  const handleViewPdf = (target = conversionResult) => {
    if (!target?.uri) return;
    router.push({
      pathname: '/studio/pdf-viewer',
      params: {
        uri: target.uri,
        name: target.fileName || 'Converted Document.pdf',
      },
    });
  };

  const uploadLock = React.useRef(false);
  const activeConversion = React.useRef(null);
  const mounted = React.useRef(true);
  useEffect(() => {
    mounted.current=true;
    warmup();
    return () => { mounted.current=false; activeConversion.current?.abort(); };
  }, []);
  const handleConvert = async () => {
    if (uploadLock.current) return;
    if (!selectedFile) {
      Alert.alert('No File', 'Please select a Word document first.');
      return;
    }

    try {
      uploadLock.current=true;
      if (!(await confirmUpload(selectedFile.name)) || !mounted.current) return;
      activeConversion.current = new AbortController();
      setIsConverting(true);
      setConversionProgress({stage:'connecting',message:'Starting the converter. This may take a minute. No file sent yet.'});
      if (!(await warmup())) throw new Error('Server unavailable. No file sent. Please try again.');
      if (!mounted.current) return;
      setConversionProgress({ stage: 'uploading', message: 'Uploading Word document...' });

      const result = await convertDocxToPdfApi({
        fileUri: selectedFile.uri,
        fileName: selectedFile.name,
        signal: activeConversion.current.signal,
        onProgress: (progress) => {
          if (mounted.current) setConversionProgress(progress);
        },
      });

      if (!mounted.current) return;
      setConversionProgress({ stage: 'saving', message: 'Saving to My files…' });

      const entry = await addRecentFile({
        fileName: result.fileName,
        uri: result.uri,
        tool: 'docx-to-pdf',
        sizeBytes: result.sizeBytes,
        sizeFormatted: result.sizeFormatted,
        format: 'pdf',
      });

      if (!mounted.current) return;
      setConversionProgress(null);
      setConversionResult({ ...result, ...entry });
      Alert.alert(
          locationLabel(entry),
          entry.downloadStatus === 'failed'
            ? 'Your file is in My files. Free up space and retry the download there.'
            : result.fileName + ' · ' + result.sizeFormatted,
          [
            { text: 'View PDF', onPress: () => handleViewPdf(result) },
            { text: 'Done', style: 'cancel' },
          ]
        );
    } catch (err) {
      if (!mounted.current) return;
      setConversionProgress(null);
      Alert.alert('Conversion Failed', err.message || 'Unable to convert Word document.');
    } finally {
      uploadLock.current=false;
      activeConversion.current = null;
      if (mounted.current) setIsConverting(false);
    }
  };

  const handleSharePdf = async () => {
    if (!conversionResult) return;
    try {
      await shareFile(
        conversionResult.uri,
        'application/pdf',
        `Share ${conversionResult.fileName}`
      );
    } catch (err) {
      Alert.alert('Action Failed', err.message);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        hasConversionInput={!!selectedFile}
        title="Word to PDF"
        subtitle="Convert .docx & .doc to PDF"
        showBack
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!selectedFile ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={[styles.emptyIconBox, { backgroundColor: '#FFEDD5' }]}>
              <Ionicons name="document-text" size={32} color="#EA580C" />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Choose Word Document</Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Supports .docx & .doc up to {isPremium ? '100 MB' : '25 MB'} · Online conversion
            </Text>

            <TouchableOpacity
              disabled={isConverting} onPress={handlePickDocx}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              activeOpacity={0.85}
            >
              <Ionicons name="folder-open-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Choose Word File</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            <Card>
              <View style={styles.fileRow}>
                <View style={[styles.fileIconBox, { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons name="document-text" size={24} color="#2563EB" />
                </View>
                <View style={styles.fileInfoCol}>
                  <Text style={[styles.fileName, { color: theme.text }]} numberOfLines={1}>
                    {selectedFile.name}
                  </Text>
                  <Text style={[styles.fileMeta, { color: theme.textSecondary }]}>
                    {selectedFile.sizeFormatted} • Microsoft Word
                  </Text>
                </View>
                <TouchableOpacity disabled={isConverting} onPress={handlePickDocx} style={styles.changeBtn}>
                  <Text style={[styles.changeBtnText, { color: theme.primary }]}>Change</Text>
                </TouchableOpacity>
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
                      <Text style={styles.convertBtnText}>Convert to PDF</Text>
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
                    <Text style={[styles.resultTitle, { color: theme.text }]}>PDF Document Ready</Text>
                    <Text style={[styles.resultSub, { color: theme.textSecondary }]}>
                      Ready to view in DocSahayak Reader or share
                    </Text>
                  </View>
                </View>

                <View style={[styles.outputFileRow, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
                  <View style={[styles.outputIconBox, { backgroundColor: '#FFE4E6' }]}>
                    <Ionicons name="document-text" size={20} color="#E11D48" />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.outputFileName, { color: theme.text }]} numberOfLines={1}>
                      {conversionResult.fileName}
                    </Text>
                    <Text style={[styles.outputFileMeta, { color: theme.textSecondary }]}>
                      {conversionResult.sizeFormatted} • Portable PDF
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => handleViewPdf(conversionResult)}
                  style={[styles.viewPdfBtn, { backgroundColor: '#E11D48' }]}
                  activeOpacity={0.85}
                >
                  <Ionicons name="eye-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.viewPdfBtnText}>Open in PDF Viewer</Text>
                </TouchableOpacity>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    onPress={() => conversionResult.downloadUri ? openDownloads() : router.push('/(tabs)/files')}
                    style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>{conversionResult.downloadUri ? 'Open Downloads' : 'My files'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleSharePdf()}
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

        <ConversionLimitations theme={theme} type="docx-to-pdf" />
      </ScrollView>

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
    marginBottom: 12,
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
  viewPdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: radius.md,
    marginBottom: 10,
  },
  viewPdfBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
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
