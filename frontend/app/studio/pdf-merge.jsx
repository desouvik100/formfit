import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import {
  pickPdfFiles,
  mergePdfDocuments,
  inspectPdfDocument,
} from '../../src/services/pdfEngine';
import { saveExportedFile, shareFile, viewPdfDocument } from '../../src/utils/fileUtils';
import { trackOperation, showRewardedAd } from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import Button from '../../src/components/common/Button';
import Badge from '../../src/components/common/Badge';
import BannerAdView from '../../src/components/ads/BannerAdView';

export default function PdfMergeScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { addRecentFile } = useStorage();
  const { isPremium } = usePremium();

  const [pdfFiles, setPdfFiles] = useState([]);
  const [isMerging, setIsMerging] = useState(false);
  const [mergedResult, setMergedResult] = useState(null);

  const handlePickPdfs = async () => {
    try {
      const selected = await pickPdfFiles(true);
      if (selected && selected.length > 0) {
        // Inspect each for page count
        const detailed = await Promise.all(
          selected.map(async (f) => {
            const info = await inspectPdfDocument(f.uri);
            return {
              ...f,
              pageCount: info.pageCount,
            };
          })
        );
        setPdfFiles((prev) => [...prev, ...detailed]);
        setMergedResult(null);
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    }
  };

  const handleMove = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= pdfFiles.length) return;
    setPdfFiles((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
    setMergedResult(null);
  };

  const handleRemove = (index) => {
    setPdfFiles((prev) => prev.filter((_, i) => i !== index));
    setMergedResult(null);
  };

  const handleMerge = async () => {
    if (pdfFiles.length < 2) {
      Alert.alert('Select Documents', 'Please choose at least two PDF files to merge together.');
      return;
    }

    try {
      setIsMerging(true);
      const result = await mergePdfDocuments(pdfFiles.map((f) => f.uri));
      setMergedResult(result);
    } catch (err) {
      Alert.alert('Merge Failed', err.message || 'Unable to merge PDF documents.');
    } finally {
      setIsMerging(false);
    }
  };

  const handleSaveAndShare = async (doShare = false) => {
    if (!mergedResult) return;

    try {
      const saved = await saveExportedFile(mergedResult.uri, 'formfit_merged', 'pdf');

      await addRecentFile({
        fileName: saved.fileName,
        uri: saved.uri,
        tool: 'pdf',
        sizeBytes: saved.sizeBytes,
        sizeFormatted: saved.sizeFormatted,
        format: 'pdf',
      });

      if (doShare) {
        await shareFile(saved.uri, 'application/pdf', 'Share Merged PDF');
      } else {
        Alert.alert(
          'Merged PDF Saved',
          `Saved ${saved.fileName} (${saved.sizeFormatted}). Available in My Files.`,
          [
            {
              text: 'Save to Downloads / Share',
              onPress: () => shareFile(saved.uri, 'application/pdf', 'Save or Share Merged PDF'),
            },
            {
              text: 'View in My Files',
              onPress: () => router.push('/(tabs)/files'),
            },
            { text: 'Done', style: 'cancel' },
          ]
        );
      }

      const op = await trackOperation(null, 'pdf_merge');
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
    if (!mergedResult) return;
    router.push({
      pathname: '/studio/pdf-viewer',
      params: {
        uri: mergedResult.uri,
        name: mergedResult.fileName || 'Merged Document.pdf',
      },
    });
  };

  const totalPages = pdfFiles.reduce((acc, f) => acc + (f.pageCount || 1), 0);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="Merge PDF Files"
        subtitle="Combine multiple documents into one clean file"
        showBack
        rightAction={
          pdfFiles.length > 0 ? (
            <TouchableOpacity onPress={() => setPdfFiles([])} style={styles.clearBtn}>
              <Ionicons name="trash-outline" size={20} color={theme.danger} />
            </TouchableOpacity>
          ) : null
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {pdfFiles.length === 0 ? (
          <Card style={styles.emptyCard}>
            <View style={[styles.emptyIconCircle, { backgroundColor: theme.surfaceSubtle }]}>
              <Ionicons name="layers-outline" size={48} color={theme.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Choose PDFs to Merge</Text>
            <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>
              Combine resumes, certificates, and multi-part documents into a single sequential PDF. Zero files uploaded to the internet.
            </Text>
            <Button
              title="Select PDF Files"
              variant="primary"
              icon={<Ionicons name="add" size={18} color="#FFFFFF" />}
              onPress={handlePickPdfs}
              style={{ width: '100%', marginTop: 12 }}
            />
          </Card>
        ) : (
          <View>
            <View style={styles.listHeaderRow}>
              <Text style={[styles.listHeading, { color: theme.text }]}>Merge Order</Text>
              <Badge variant="primary" label={`${pdfFiles.length} Files • ${totalPages} Total Pages`} />
            </View>

            <View style={styles.filesList}>
              {pdfFiles.map((file, idx) => (
                <Card key={idx} style={styles.fileItemCard}>
                  <View style={styles.fileItemRow}>
                    <View style={[styles.orderCircle, { backgroundColor: theme.surfaceSubtle }]}>
                      <Text style={[styles.orderNumber, { color: theme.text }]}>{idx + 1}</Text>
                    </View>

                    <View style={styles.fileInfoCol}>
                      <Text style={[styles.fileItemName, { color: theme.text }]} numberOfLines={1}>
                        {file.name}
                      </Text>
                      <Text style={[styles.fileItemMeta, { color: theme.textSecondary }]}>
                        {file.pageCount} {file.pageCount === 1 ? 'Page' : 'Pages'} • {file.sizeFormatted}
                      </Text>
                    </View>

                    <View style={styles.itemActions}>
                      <TouchableOpacity
                        onPress={() => handleMove(idx, -1)}
                        disabled={idx === 0}
                        style={[styles.arrowBtn, { opacity: idx === 0 ? 0.25 : 1 }]}
                      >
                        <Ionicons name="chevron-up" size={18} color={theme.text} />
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleMove(idx, 1)}
                        disabled={idx === pdfFiles.length - 1}
                        style={[styles.arrowBtn, { opacity: idx === pdfFiles.length - 1 ? 0.25 : 1 }]}
                      >
                        <Ionicons name="chevron-down" size={18} color={theme.text} />
                      </TouchableOpacity>

                      <TouchableOpacity onPress={() => handleRemove(idx)} style={styles.removeBtn}>
                        <Ionicons name="close" size={18} color={theme.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </Card>
              ))}

              <TouchableOpacity
                onPress={handlePickPdfs}
                style={[styles.addMoreBtn, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}
              >
                <Ionicons name="add" size={20} color={theme.primary} />
                <Text style={[styles.addMoreText, { color: theme.primary }]}>Add Another PDF</Text>
              </TouchableOpacity>
            </View>

            <Button
              title={mergedResult ? 'Re-Merge Documents' : 'Merge All PDFs Now'}
              variant="primary"
              loading={isMerging}
              icon={<Ionicons name="layers" size={18} color="#FFFFFF" />}
              onPress={handleMerge}
              style={{ marginBottom: 16 }}
            />

            {mergedResult && (
              <Card style={styles.resultCard}>
                <View style={styles.resultHeader}>
                  <Ionicons name="checkmark-circle" size={26} color={theme.success} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>Merge Complete</Text>
                    <Text style={[styles.resultSubtitle, { color: theme.textSecondary }]}>
                      {mergedResult.pageCount} Pages • {mergedResult.sizeFormatted}
                    </Text>
                  </View>
                </View>

                <Button
                  title="View & Read Merged PDF"
                  variant="primary"
                  icon={<Ionicons name="eye-outline" size={18} color="#FFFFFF" />}
                  onPress={handleViewPdf}
                  style={{ width: '100%', marginBottom: 10 }}
                />

                <View style={styles.resultButtons}>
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
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  listHeading: {
    fontSize: 16,
    fontWeight: '700',
  },
  filesList: {
    marginBottom: 16,
  },
  fileItemCard: {
    marginBottom: 10,
    padding: 12,
  },
  fileItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  orderCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  orderNumber: {
    fontSize: 13,
    fontWeight: '700',
  },
  fileInfoCol: {
    flex: 1,
  },
  fileItemName: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  fileItemMeta: {
    fontSize: 12,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  arrowBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    gap: 8,
    marginTop: 6,
  },
  addMoreText: {
    fontSize: 13,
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
  resultButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  clearBtn: {
    padding: 4,
  },
});

