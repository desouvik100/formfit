import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import {
  pickPdfFiles,
  splitPdfDocument,
  inspectPdfDocument,
} from '../../src/services/pdfEngine';
import { saveExportedFile, shareFile, viewPdfDocument } from '../../src/utils/fileUtils';
import { trackOperation, showRewardedAd } from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import Button from '../../src/components/common/Button';
import Badge from '../../src/components/common/Badge';
import BannerAdView from '../../src/components/ads/BannerAdView';

export default function PdfSplitScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { theme } = useTheme();
  const { addRecentFile } = useStorage();
  const { isPremium } = usePremium();

  const [selectedFile, setSelectedFile] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [selectedPages, setSelectedPages] = useState([]);
  const [rangeInput, setRangeInput] = useState('');

  const [isSplitting, setIsSplitting] = useState(false);
  const [splitResult, setSplitResult] = useState(null);

  useEffect(() => {
    const incomingUri = typeof params?.uri === 'string' ? params.uri : '';
    const incomingName = typeof params?.name === 'string' ? params.name : 'Document.pdf';
    if (!incomingUri) return;

    let active = true;
    (async () => {
      try {
        const info = await inspectPdfDocument(incomingUri);
        if (!active) return;
        setSelectedFile({
          uri: incomingUri,
          name: incomingName,
          sizeBytes: info.sizeBytes || 0,
          sizeFormatted: info.sizeFormatted || 'Saved',
        });
        setTotalPages(info.pageCount || 1);
        setSelectedPages([1]);
        setRangeInput('1');
        setSplitResult(null);
      } catch (err) {
        console.warn('Preload split PDF error:', err?.message);
      }
    })();

    return () => {
      active = false;
    };
  }, [params?.uri, params?.name]);

  const handlePick = async () => {
    try {
      const files = await pickPdfFiles(false);
      if (files && files.length > 0) {
        const file = files[0];
        const info = await inspectPdfDocument(file.uri);
        setSelectedFile(file);
        setTotalPages(info.pageCount);
        setSelectedPages([1]); // Select page 1 by default
        setRangeInput('1');
        setSplitResult(null);
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    }
  };

  const togglePageSelection = (pageNum) => {
    setSelectedPages((prev) => {
      let updated;
      if (prev.includes(pageNum)) {
        updated = prev.filter((p) => p !== pageNum);
      } else {
        updated = [...prev, pageNum].sort((a, b) => a - b);
      }
      setRangeInput(updated.join(', '));
      return updated;
    });
    setSplitResult(null);
  };

  const handleParseRange = (text) => {
    setRangeInput(text);
    // Parse "1-3, 5" or "1,2,3"
    try {
      const parts = text.split(/[,;\s]+/);
      const set = new Set();
      for (const p of parts) {
        if (!p) continue;
        if (p.includes('-')) {
          const [startStr, endStr] = p.split('-');
          const start = parseInt(startStr, 10);
          const end = parseInt(endStr, 10);
          if (!isNaN(start) && !isNaN(end)) {
            for (let i = Math.min(start, end); i <= Math.max(start, end); i++) {
              if (i >= 1 && i <= totalPages) set.add(i);
            }
          }
        } else {
          const num = parseInt(p, 10);
          if (!isNaN(num) && num >= 1 && num <= totalPages) {
            set.add(num);
          }
        }
      }
      setSelectedPages(Array.from(set).sort((a, b) => a - b));
    } catch {}
  };

  const handleSplit = async () => {
    if (!selectedFile) {
      Alert.alert('No Document', 'Please choose a PDF document first.');
      return;
    }

    if (selectedPages.length === 0) {
      Alert.alert('No Pages Selected', 'Please select at least one page to extract.');
      return;
    }

    try {
      setIsSplitting(true);

      const result = await splitPdfDocument({
        pdfUri: selectedFile.uri,
        pageIndices: selectedPages,
      });

      setSplitResult(result);
    } catch (err) {
      Alert.alert('Split Failed', err.message || 'Unable to extract PDF pages.');
    } finally {
      setIsSplitting(false);
    }
  };

  const handleSaveAndShare = async (doShare = false) => {
    if (!splitResult) return;

    try {
      const saved = await saveExportedFile(splitResult.uri, 'formfit_split', 'pdf');

      await addRecentFile({
        fileName: saved.fileName,
        uri: saved.uri,
        tool: 'pdf',
        sizeBytes: saved.sizeBytes,
        sizeFormatted: saved.sizeFormatted,
        format: 'pdf',
      });

      if (doShare) {
        await shareFile(saved.uri, 'application/pdf', 'Share Extracted PDF Pages');
      } else {
        Alert.alert(
          'Pages Saved',
          `Successfully extracted ${splitResult.pageCount} pages (${saved.sizeFormatted}). Available in My Files.`,
          [
            {
              text: 'Save to Downloads / Share',
              onPress: () => shareFile(saved.uri, 'application/pdf', 'Save or Share Extracted Pages'),
            },
            {
              text: 'View in My Files',
              onPress: () => router.push('/(tabs)/files'),
            },
            { text: 'Done', style: 'cancel' },
          ]
        );
      }

      const op = await trackOperation(null, 'pdf_split');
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
      }
    } catch (err) {
      Alert.alert('Save Failed', err.message);
    }
  };

  const handleViewPdf = () => {
    if (!splitResult) return;
    router.push({
      pathname: '/studio/pdf-viewer',
      params: {
        uri: splitResult.uri,
        name: splitResult.fileName || 'Extracted Pages.pdf',
      },
    });
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="Split PDF Document"
        subtitle="Extract specific pages or page ranges"
        showBack
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!selectedFile ? (
          <Card style={styles.emptyCard}>
            <View style={[styles.emptyIconCircle, { backgroundColor: theme.surfaceSubtle }]}>
              <Ionicons name="cut-outline" size={48} color="#10B981" />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Select PDF to Split</Text>
            <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>
              Extract a single application page, remove extra pages, or separate multi-page documents.
            </Text>
            <Button
              title="Pick PDF File"
              variant="primary"
              icon={<Ionicons name="document-text-outline" size={18} color="#FFFFFF" />}
              onPress={handlePick}
              style={{ width: '100%', marginTop: 12 }}
            />
          </Card>
        ) : (
          <View>
            {/* File Info Card */}
            <Card style={styles.fileInfoCard}>
              <View style={styles.fileHeaderRow}>
                <View style={[styles.pdfIconCircle, { backgroundColor: 'rgba(239, 68, 68, 0.12)' }]}>
                  <Ionicons name="document-text" size={24} color="#EF4444" />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.docName, { color: theme.text }]} numberOfLines={1}>
                    {selectedFile.name}
                  </Text>
                  <Text style={[styles.docMeta, { color: theme.textSecondary }]}>
                    {totalPages} Total Pages • {selectedFile.sizeFormatted}
                  </Text>
                </View>
                <TouchableOpacity onPress={handlePick} style={styles.changeBtn}>
                  <Text style={[styles.changeText, { color: theme.primary }]}>Change</Text>
                </TouchableOpacity>
              </View>
            </Card>

            {/* Interactive Page Selector */}
            <Card style={styles.selectorCard}>
              <View style={styles.selectorHeader}>
                <Text style={[styles.selectorTitle, { color: theme.text }]}>Select Pages to Extract</Text>
                <Badge variant="primary" label={`${selectedPages.length} Selected`} />
              </View>

              <Text style={[styles.helperText, { color: theme.textSecondary }]}>
                Tap any page number to toggle, or type ranges like "1-3, 5" below:
              </Text>

              {/* Grid of Page Numbers */}
              <View style={styles.pagesGrid}>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => {
                  const isSelected = selectedPages.includes(num);
                  return (
                    <TouchableOpacity
                      key={num}
                      onPress={() => togglePageSelection(num)}
                      style={[
                        styles.pageBox,
                        {
                          backgroundColor: isSelected ? theme.primary : theme.surfaceSubtle,
                          borderColor: isSelected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.pageNumber, { color: isSelected ? '#FFF' : theme.text }]}>
                        {num}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Range Input Field */}
              <View style={styles.rangeInputContainer}>
                <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Page Range</Text>
                <TextInput
                  value={rangeInput}
                  onChangeText={handleParseRange}
                  placeholder="e.g. 1-2, 4"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                />
              </View>

              <Button
                title={splitResult ? 'Re-Extract Pages' : `Extract ${selectedPages.length} Pages`}
                variant="primary"
                loading={isSplitting}
                icon={<Ionicons name="cut" size={18} color="#FFFFFF" />}
                onPress={handleSplit}
                style={{ marginTop: 14 }}
              />
            </Card>

            {/* Split Result Card */}
            {splitResult && (
              <Card style={styles.resultCard}>
                <View style={styles.resultHeader}>
                  <Ionicons name="checkmark-circle" size={26} color={theme.success} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>Extraction Complete</Text>
                    <Text style={[styles.resultSubtitle, { color: theme.textSecondary }]}>
                      Extracted {splitResult.pageCount} of {splitResult.totalOriginalPages} pages • {splitResult.sizeFormatted}
                    </Text>
                  </View>
                </View>

                <Button
                  title="View & Read Extracted PDF"
                  variant="primary"
                  icon={<Ionicons name="eye-outline" size={18} color="#FFFFFF" />}
                  onPress={handleViewPdf}
                  style={{ width: '100%', marginBottom: 10 }}
                />

                <View style={styles.resultActions}>
                  <Button
                    title="Save to Device"
                    variant="secondary"
                    icon={<Ionicons name="download-outline" size={18} color={theme.text} />}
                    onPress={() => handleSaveAndShare(false)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Share"
                    variant="secondary"
                    icon={<Ionicons name="share-social-outline" size={18} color={theme.text} />}
                    onPress={() => handleSaveAndShare(true)}
                    style={{ flex: 1 }}
                  />
                </View>
              </Card>
            )}
          </View>
        )}
      </ScrollView>
      <BannerAdView />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 44,
    paddingHorizontal: 20,
    marginTop: 20,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  fileInfoCard: {
    padding: 14,
    marginBottom: 14,
  },
  fileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pdfIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docName: {
    fontSize: 14,
    fontWeight: '700',
  },
  docMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  changeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  selectorCard: {
    padding: 16,
    marginBottom: 16,
  },
  selectorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  selectorTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
  },
  pagesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  pageBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNumber: {
    fontSize: 14,
    fontWeight: '700',
  },
  rangeInputContainer: {
    marginBottom: 10,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '600',
  },
  resultCard: {
    padding: 16,
    marginBottom: 20,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  resultTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  resultSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  resultActions: {
    flexDirection: 'row',
    gap: 12,
  },
  changeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});

