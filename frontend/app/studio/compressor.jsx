import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { pickImageFromGallery, captureImageWithCamera } from '../../src/services/imageProcessor';
import { compressImageToTarget, COMPRESSION_PRESETS } from '../../src/services/imageCompressor';
import { saveExportedFile, shareFile } from '../../src/utils/fileUtils';
import { formatFileSize } from '../../src/utils/unitConverter';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import CustomSlider from '../../src/components/common/CustomSlider';
import { radius, spacing, shadows } from '../../src/theme';

const OUTPUT_FORMATS = [
  { id: 'jpg', label: 'JPG', hint: 'Smallest file' },
  { id: 'webp', label: 'WEBP', hint: 'Sharp web ratio' },
  { id: 'png', label: 'PNG', hint: 'Lossless edges' },
];

export default function ImageCompressorScreen() {
  const { theme } = useTheme();
  const { addRecentFile } = useStorage();
  const router = useRouter();

  const { kb } = useLocalSearchParams();
  const requestedKB = COMPRESSION_PRESETS.find(p => String(p.targetKB) === kb)?.targetKB;
  const operation = useRef(null);
  const saving = useRef(false);
  useEffect(()=>()=>{ if (operation.current) operation.current.cancelled = true; },[]);
  const [sourceImage, setSourceImage] = useState(null);
  const [selectedTargetKB, setSelectedTargetKB] = useState(requestedKB || 50);
  const [customKBInput, setCustomKBInput] = useState(String(requestedKB || 50));
  const [enforceStrictMax, setEnforceStrictMax] = useState(true);
  const [embed300Dpi, setEmbed300Dpi] = useState(true);
  const [format, setFormat] = useState('jpg');
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressionProgress, setCompressionProgress] = useState(null);
  const [compressionResult, setCompressionResult] = useState(null);
  const [previewMode, setPreviewMode] = useState('compressed'); // 'original' | 'compressed'

  const maxSliderKB = Math.max(
    500,
    Math.min(2000, Math.round(((sourceImage?.sizeBytes || 1000000) / 1024)))
  );

  const handlePick = async (fromCamera = false) => {
    try {
      const picked = fromCamera
        ? await captureImageWithCamera()
        : await pickImageFromGallery();
      if (picked) {
        setSourceImage(picked);
        setCompressionResult(null);
        setPreviewMode('compressed');
        const originalKB = Math.round((picked.sizeBytes || 100000) / 1024);
        const suggestedKB = requestedKB || Math.max(10, Math.min(500, Math.round(originalKB * 0.4)));
        setSelectedTargetKB(suggestedKB);
        setCustomKBInput(String(suggestedKB));
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    }
  };

  const handleSliderChange = (newKB) => {
    setCompressionResult(null);
    const val = Math.round(newKB);
    setSelectedTargetKB(val);
    setCustomKBInput(String(val));
  };

  const handleCustomInput = (text) => {
    setCompressionResult(null);
    const digits = text.replace(/[^0-9]/g, '');
    setCustomKBInput(digits);
    setSelectedTargetKB(Number(digits));
  };

  const handlePresetTap = (kb) => {
    setCompressionResult(null);
    setSelectedTargetKB(kb);
    setCustomKBInput(String(kb));
  };

  const handleRunCompression = async () => {
    if (!sourceImage) {
      Alert.alert('No Image', 'Please pick an image to compress.');
      return;
    }

    if (selectedTargetKB < 5 || selectedTargetKB > maxSliderKB) {
      Alert.alert('Check your limit', `Enter a size between 5 and ${maxSliderKB} KB.`);
      return;
    }

    if(operation.current) return;
    const task = {cancelled:false};
    operation.current = task;
    try {
      setIsCompressing(true);
      setCompressionResult(null);
      setCompressionProgress({ current: 0, total: 15 });

      const result = await compressImageToTarget({
        sourceUri: sourceImage.uri,
        dimensions: sourceImage,
        shouldCancel:()=>task.cancelled,
        targetKB: selectedTargetKB,
        format,
        enforceMaxKBOnly: enforceStrictMax,
        dpi: embed300Dpi && format !== 'webp' ? 300 : null,
        onProgress: (current, total) => setCompressionProgress({ current, total }),
      });

      if(task.cancelled) return;
      setCompressionResult(result);
      setPreviewMode('compressed');

      if (!result.achieved) {
        Alert.alert(
          'Target Size Notice',
          `Result: ${result.sizeFormatted}. Check the size against your form before submitting.`
        );
      }
    } catch (err) {
      if (!task.cancelled) Alert.alert('Compression Failed', err.message || 'Unable to compress image.');
    } finally {
      operation.current=null;
      setIsCompressing(false);
      setCompressionProgress(null);
    }
  };

  const handleSaveAndShare = async (doShare = false) => {
    if (!compressionResult || saving.current) return;
    if (enforceStrictMax && compressionResult.sizeBytes > selectedTargetKB * 1024) {
      Alert.alert('Over the upload limit', 'Try JPG or increase the limit before saving.');
      return;
    }

    try {
      saving.current=true;
      const saved = await saveExportedFile(compressionResult.uri, 'compressed_image', format);

      await addRecentFile({
        fileName: saved.fileName,
        uri: saved.uri,
        tool: 'compressor',
        sizeBytes: saved.sizeBytes,
        sizeFormatted: saved.sizeFormatted,
        format,
        width: compressionResult.width,
        height: compressionResult.height,
        dpi: compressionResult.dpi || undefined,
      });

      if (doShare) {
        const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
        await shareFile(saved.uri, mime, `Share ${saved.fileName}`);
      } else {
        Alert.alert(
          'Image Saved',
          `Saved ${saved.fileName} (${saved.sizeFormatted}). Available in My Files.`,
          [
            {
              text: 'Save to Downloads / Share',
              onPress: () =>
                shareFile(
                  saved.uri,
                  format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg',
                  `Save ${saved.fileName}`
                ),
            },
            {
              text: 'View in My Files',
              onPress: () => router.push('/(tabs)/files'),
            },
            { text: 'Done', style: 'cancel' },
          ]
        );
      }


    } catch (err) {
      Alert.alert('Save Error', err.message);
    } finally {saving.current=false;}
  };

  const savedDeltaBytes = compressionResult
    ? Math.max(0, (compressionResult.initialSizeBytes || sourceImage?.sizeBytes || 0) - compressionResult.sizeBytes)
    : 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="Compress Image"
        subtitle={requestedKB ? `Photo limit · ${requestedKB} KB` : "Choose a photo size limit"}
        showBack
        rightAction={
          sourceImage ? (
            <TouchableOpacity
              disabled={isCompressing}
              onPress={() => {
                setSourceImage(null);
                setCompressionResult(null);
              }}
              style={[styles.headerActionBtn, { backgroundColor: theme.surfaceSubtle }]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="trash-outline" size={17} color={theme.danger} />
            </TouchableOpacity>
          ) : null
        }
      />

      {isCompressing && <TouchableOpacity style={{padding:16}} accessibilityRole="button"
          onPress={()=>{if(operation.current)operation.current.cancelled=true;}}>
        <Text style={{textAlign:'center',color:theme.primary,fontWeight:'700'}}>
          Cancel compression · {Math.floor(100*(compressionProgress?.current || 0)/(compressionProgress?.total || 1))}%
        </Text>
      </TouchableOpacity>}
      <ScrollView pointerEvents={isCompressing ? "none" : "auto"} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!sourceImage ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface }]}>
            <View style={[styles.emptyIconBox, { backgroundColor: theme.badgeBg }]}>
              <Ionicons name="contract-outline" size={34} color={theme.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Select Image to Optimize</Text>
            <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              Choose a photo from your phone or take one. Check the final size before saving.
            </Text>

            <View style={styles.emptyActionButtons}>
              <TouchableOpacity
                onPress={() => handlePick(false)}
                style={[styles.primaryUploadBtn, { backgroundColor: theme.primary }]}
                activeOpacity={0.85}
              >
                <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                <Text style={styles.primaryUploadBtnText}>From Gallery</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handlePick(true)}
                style={[styles.secondaryUploadBtn, { backgroundColor: theme.surfaceSubtle }]}
                activeOpacity={0.8}
              >
                <Ionicons name="camera-outline" size={18} color={theme.text} />
                <Text style={[styles.secondaryUploadBtnText, { color: theme.text }]}>Take Photo</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View>
            {/* Preview + Source Specs */}
            <Card>
              <View style={[styles.previewContainer, { backgroundColor: theme.surfaceSubtle }]}>
                <Image
                  source={{
                    uri:
                      previewMode === 'compressed' && compressionResult
                        ? compressionResult.uri
                        : sourceImage.uri,
                  }}
                  style={styles.previewImage}
                  resizeMode="contain"
                />

                {compressionResult && (
                  <View style={styles.togglePillWrapper}>
                    <View style={[styles.togglePillTrack, { backgroundColor: 'rgba(15, 23, 42, 0.78)' }]}>
                      <TouchableOpacity
                        onPress={() => setPreviewMode('original')}
                        style={[
                          styles.togglePillBtn,
                          previewMode === 'original' && styles.togglePillBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.togglePillText,
                            previewMode === 'original' && styles.togglePillTextActive,
                          ]}
                        >
                          Original
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setPreviewMode('compressed')}
                        style={[
                          styles.togglePillBtn,
                          previewMode === 'compressed' && styles.togglePillBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.togglePillText,
                            previewMode === 'compressed' && styles.togglePillTextActive,
                          ]}
                        >
                          Compressed
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                <TouchableOpacity
                  onPress={() => handlePick(false)}
                  style={styles.changePhotoPill}
                  activeOpacity={0.8}
                >
                  <Ionicons name="sync-outline" size={13} color="#FFFFFF" />
                  <Text style={styles.changePhotoText}>Change</Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.infoBanner, { backgroundColor: theme.surfaceSubtle }]}>
                <View style={styles.infoCol}>
                  <Text style={[styles.infoLabel, { color: theme.textMuted }]}>ORIGINAL SIZE</Text>
                  <Text style={[styles.infoValue, { color: theme.text }]}>
                    {sourceImage.sizeFormatted || 'Unknown'}
                  </Text>
                </View>
                <View style={[styles.infoDivider, { backgroundColor: theme.border }]} />
                <View style={styles.infoCol}>
                  <Text style={[styles.infoLabel, { color: theme.textMuted }]}>DIMENSIONS</Text>
                  <Text style={[styles.infoValue, { color: theme.text }]}>
                    {sourceImage.width && sourceImage.height
                      ? `${sourceImage.width}×${sourceImage.height}`
                      : 'Auto'}
                  </Text>
                </View>
                <View style={[styles.infoDivider, { backgroundColor: theme.border }]} />
                <View style={styles.infoCol}>
                  <Text style={[styles.infoLabel, { color: theme.textMuted }]}>SOURCE TYPE</Text>
                  <Text style={[styles.infoValue, { color: theme.text }]}>
                    {(sourceImage.fileName?.split('.').pop() || 'JPG').toUpperCase()}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Target Slider & Format Controls */}
            <Card style={styles.controlsCard}>
              <View style={styles.sliderHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.controlTitle, { color: theme.text }]}>Target File Size</Text>
                  <Text style={[styles.controlSub, { color: theme.textSecondary }]}>
                    Slide smoothly or type an exact KB limit
                  </Text>
                </View>

                <View style={[styles.numericInputBox, { backgroundColor: theme.surfaceSubtle }]}>
                  <TextInput
                    value={customKBInput}
                    onChangeText={handleCustomInput}
                    keyboardType="number-pad"
                    style={[styles.numericInputText, { color: theme.primary }]}
                    maxLength={4}
                  />
                  <Text style={[styles.numericInputUnit, { color: theme.textSecondary }]}>KB</Text>
                </View>
              </View>

              <CustomSlider
                min={5}
                max={maxSliderKB}
                step={5}
                value={Math.min(selectedTargetKB, maxSliderKB)}
                onChange={handleSliderChange}
                unit="KB"
              />

              {/* Small Optional Preset Shortcuts */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.presetsRow}
              >
                {COMPRESSION_PRESETS.map((p) => {
                  const isSelected = selectedTargetKB === p.targetKB;
                  return (
                    <TouchableOpacity
                      key={p.targetKB}
                      onPress={() => handlePresetTap(p.targetKB)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: isSelected ? theme.primary : theme.surfaceSubtle,
                        },
                      ]}
                      activeOpacity={0.75}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          { color: isSelected ? '#FFFFFF' : theme.text },
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Export Format Selector Pills */}
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>EXPORT FORMAT</Text>
              <View style={styles.formatRow}>
                {OUTPUT_FORMATS.map((f) => {
                  const active = format === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      onPress={() => {
                        setFormat(f.id);
                        setCompressionResult(null);
                      }}
                      style={[
                        styles.formatPill,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                        },
                      ]}
                    >
                      <Text style={[styles.formatPillLabel, { color: active ? '#FFFFFF' : theme.text }]}>
                        {f.label}
                      </Text>
                      <Text
                        style={[
                          styles.formatPillHint,
                          { color: active ? 'rgba(255,255,255,0.82)' : theme.textSecondary },
                        ]}
                      >
                        {f.hint}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Strict Max KB Toggle */}
              <TouchableOpacity
                onPress={() => { setCompressionResult(null); setEnforceStrictMax(!enforceStrictMax); }}
                style={styles.checkboxRow}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={enforceStrictMax ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={enforceStrictMax ? theme.primary : theme.textMuted}
                />
                <Text style={[styles.checkboxLabel, { color: theme.text }]}>
                  Strictly enforce ≤ {selectedTargetKB} KB on final output
                </Text>
              </TouchableOpacity>

              {/* 300 DPI Header Embedding Toggle */}
              {format !== 'webp' && (
                <TouchableOpacity
                  onPress={() => {
                    setEmbed300Dpi(!embed300Dpi);
                    setCompressionResult(null);
                  }}
                  style={styles.checkboxRow}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name={embed300Dpi ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={embed300Dpi ? theme.primary : theme.textMuted}
                  />
                  <Text style={[styles.checkboxLabel, { color: theme.text }]}>
                    Embed 300 DPI print density metadata ({format.toUpperCase()})
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={handleRunCompression}
                disabled={isCompressing}
                style={[styles.compressButton, { backgroundColor: theme.primary }, isCompressing && { opacity: 0.85 }]}
                activeOpacity={0.88}
              >
                {isCompressing ? (
                  <View style={styles.compressingRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.compressButtonText}>
                      Optimizing ({compressionProgress?.current || 1}/{compressionProgress?.total || 15})...
                    </Text>
                  </View>
                ) : (
                  <View style={styles.compressingRow}>
                    <Ionicons name="sparkles" size={17} color="#FFFFFF" />
                    <Text style={styles.compressButtonText}>Compress to {selectedTargetKB} KB</Text>
                  </View>
                )}
              </TouchableOpacity>
            </Card>

            {/* Result Card */}
            {compressionResult && (
              <Card style={styles.resultCard}>
                <View style={styles.resultHeader}>
                  <View
                    style={[
                      styles.resultIconSquircle,
                      { backgroundColor: compressionResult.achieved ? theme.successBg : '#FEF3C7' },
                    ]}
                  >
                    <Ionicons
                      name={compressionResult.achieved ? 'checkmark' : 'alert-outline'}
                      size={18}
                      color={compressionResult.achieved ? theme.success : '#D97706'}
                    />
                  </View>
                  <View style={styles.resultTitleCol}>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>
                      {compressionResult.achieved ? 'Verified Output Ready' : 'Check output size'}
                    </Text>
                    <Text style={[styles.resultSub, { color: theme.textSecondary }]}>
                      {compressionResult.width}×{compressionResult.height} px • {format.toUpperCase()}
                      {compressionResult.dpi ? ` • ${compressionResult.dpi} DPI` : ''}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.reductionPill,
                      { backgroundColor: compressionResult.achieved ? theme.successBg : '#FEF3C7' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.reductionText,
                        { color: compressionResult.achieved ? theme.success : '#B45309' },
                      ]}
                    >
                      -{compressionResult.percentReduced}%
                    </Text>
                  </View>
                </View>

                <View style={[styles.statsGrid, { backgroundColor: theme.surfaceSubtle }]}>
                  <View style={styles.statBox}>
                    <Text style={[styles.statLabel, { color: theme.textMuted }]}>ORIGINAL</Text>
                    <Text style={[styles.statValue, { color: theme.text }]}>
                      {compressionResult.initialSizeFormatted || sourceImage.sizeFormatted}
                    </Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={[styles.statLabel, { color: theme.textMuted }]}>COMPRESSED</Text>
                    <Text style={[styles.statValue, { color: theme.primary }]}>
                      {compressionResult.sizeFormatted}
                    </Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={[styles.statLabel, { color: theme.textMuted }]}>SAVED</Text>
                    <Text style={[styles.statValue, { color: theme.success }]}>
                      {formatFileSize(savedDeltaBytes)}
                    </Text>
                  </View>
                </View>

                {!compressionResult.achieved && (
                  <View style={[styles.warnBox, { backgroundColor: '#FEF3C7' }]}>
                    <Ionicons name="warning-outline" size={16} color="#B45309" />
                    <Text style={styles.warnText}>
                      Result: {compressionResult.sizeFormatted}. Target: {selectedTargetKB} KB. Try another format or adjust your target.
                    </Text>
                  </View>
                )}

                <View style={styles.exportRow}>
                  <TouchableOpacity
                    onPress={() => handleSaveAndShare(false)}
                    style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>Save</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleSaveAndShare(true)}
                    style={[styles.shareBtn, { backgroundColor: theme.surfaceSubtle }]}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="share-social-outline" size={17} color={theme.text} />
                    <Text style={[styles.shareBtnText, { color: theme.text }]}>Share</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleRunCompression}
                    style={[styles.retryBtn, { backgroundColor: theme.surfaceSubtle }]}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="refresh-outline" size={17} color={theme.text} />
                  </TouchableOpacity>
                </View>
              </Card>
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
  emptyCard: {
    borderRadius: 22,
    paddingVertical: 36,
    paddingHorizontal: 22,
    alignItems: 'center',
    ...shadows.card,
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
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 22,
  },
  emptyActionButtons: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  primaryUploadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: radius.md,
  },
  primaryUploadBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  secondaryUploadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 14,
  },
  secondaryUploadBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  previewContainer: {
    height: 220,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  previewImage: {
    width: '94%',
    height: '88%',
  },
  togglePillWrapper: {
    position: 'absolute',
    bottom: 10,
    alignSelf: 'center',
  },
  togglePillTrack: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 3,
  },
  togglePillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  togglePillBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  togglePillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  togglePillTextActive: {
    color: '#0F172A',
    fontWeight: '700',
  },
  changePhotoPill: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  changePhotoText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 10,
    marginTop: 12,
  },
  infoCol: {
    flex: 1,
    alignItems: 'center',
  },
  infoDivider: {
    width: 1,
    height: 26,
  },
  infoLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  controlsCard: {
    marginTop: 14,
  },
  sliderHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  controlTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  controlSub: {
    fontSize: 12,
    marginTop: 2,
  },
  numericInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 38,
    gap: 4,
  },
  numericInputText: {
    fontSize: 15,
    fontWeight: '800',
    minWidth: 34,
    textAlign: 'right',
  },
  numericInputUnit: {
    fontSize: 11,
    fontWeight: '700',
  },
  presetsRow: {
    paddingVertical: 10,
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginTop: 6,
    marginBottom: 8,
  },
  formatRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  formatPill: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    alignItems: 'center',
  },
  formatPillLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  formatPillHint: {
    fontSize: 10,
    marginTop: 2,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  compressButton: {
    paddingVertical: 14,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  compressingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compressButtonText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  resultCard: {
    marginTop: 14,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  resultIconSquircle: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitleCol: {
    flex: 1,
    marginLeft: 10,
  },
  resultTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  resultSub: {
    fontSize: 12,
    marginTop: 2,
  },
  reductionPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.xs,
  },
  reductionText: {
    fontSize: 12,
    fontWeight: '800',
  },
  statsGrid: {
    flexDirection: 'row',
    borderRadius: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  statValue: {
    fontSize: 13.5,
    fontWeight: '800',
    marginTop: 2,
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    marginBottom: 12,
  },
  warnText: {
    flex: 1,
    fontSize: 11.5,
    color: '#92400E',
    lineHeight: 16,
  },
  exportRow: {
    flexDirection: 'row',
    gap: 8,
  },
  saveBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  shareBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  retryBtn: {
    width: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
});
