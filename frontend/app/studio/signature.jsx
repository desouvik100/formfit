import React, { useEffect, useRef, useState } from 'react';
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
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import {
  pickImageFromGallery,
  captureImageWithCamera,
} from '../../src/services/imageProcessor';
import { processSignature } from '../../src/services/signatureCleaner';
import { saveExportedFile, shareFile } from '../../src/utils/fileUtils';
import { trackOperation, showRewardedAd } from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import CustomSlider from '../../src/components/common/CustomSlider';
import ImageFilterBridge from '../../src/components/common/ImageFilterBridge';
import { radius, spacing, shadows } from '../../src/theme';

const SIGNATURE_PRESETS = [
  { id: 'exam', label: 'Exam Portal', sub: '140×60 px', w: 140, h: 60, maxKB: 20 },
  { id: 'bank', label: 'Bank / KYC', sub: '200×100 px', w: 200, h: 100, maxKB: 50 },
  { id: 'hd', label: 'High Res', sub: '300×150 px', w: 300, h: 150, maxKB: 50 },
];

export default function SignatureStudioScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { theme, isDark } = useTheme();
  const { addRecentFile } = useStorage();
  const { isPremium } = usePremium();
  const bridgeRef = useRef(null);

  const [rawSignature, setRawSignature] = useState(null);
  const [rotateAngle, setRotateAngle] = useState(0);

  const [targetWidth, setTargetWidth] = useState('140');
  const [targetHeight, setTargetHeight] = useState('60');
  const [maxKbTarget, setMaxKbTarget] = useState(20);
  const [maxKbInput, setMaxKbInput] = useState('20');
  const [threshold, setThreshold] = useState(60);
  const [contrastLevel, setContrastLevel] = useState('high');
  const [invertInk, setInvertInk] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [processedSignature, setProcessedSignature] = useState(null);
  const [previewMode, setPreviewMode] = useState('cleaned');

  useEffect(() => {
    if (params?.width) setTargetWidth(String(params.width));
    if (params?.height) setTargetHeight(String(params.height));
    if (params?.maxKB) {
      const kb = parseInt(String(params.maxKB), 10);
      if (!isNaN(kb) && kb > 0) {
        setMaxKbTarget(kb);
        setMaxKbInput(String(kb));
      }
    }
  }, [params?.width, params?.height, params?.maxKB]);

  const runSignaturePipeline = async (
    imgObj = rawSignature,
    overrides = {}
  ) => {
    if (!imgObj) return;
    const wNum = parseInt(overrides.width ?? targetWidth, 10);
    const hNum = parseInt(overrides.height ?? targetHeight, 10);
    if (isNaN(wNum) || wNum < 40 || isNaN(hNum) || hNum < 20) return;

    try {
      setIsProcessing(true);
      const result = await processSignature({
        sourceUri: imgObj.uri,
        rotateDegrees: overrides.rotate ?? rotateAngle,
        targetWidth: wNum,
        targetHeight: hNum,
        unit: 'px',
        dpi: 300,
        threshold: overrides.threshold ?? threshold,
        contrast: overrides.contrast ?? contrastLevel,
        invert: overrides.invert ?? invertInk,
        targetMaxKB: overrides.maxKB ?? maxKbTarget,
        canvasBridge: bridgeRef.current,
      });

      setProcessedSignature(result);
      setPreviewMode('cleaned');
    } catch (err) {
      Alert.alert('Processing Failed', err.message || 'Unable to clean signature.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePick = async (fromCamera = false) => {
    try {
      const img = fromCamera
        ? await captureImageWithCamera()
        : await pickImageFromGallery();
      if (img) {
        setRawSignature(img);
        setProcessedSignature(null);
        setRotateAngle(0);
        // Immediately clean signature upon import so user sees instant before/after result
        await runSignaturePipeline(img, { rotate: 0 });
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    }
  };

  const handleApplyPreset = (p) => {
    setTargetWidth(String(p.w));
    setTargetHeight(String(p.h));
    setMaxKbTarget(p.maxKB);
    setMaxKbInput(String(p.maxKB));
    setProcessedSignature(null);
    if (rawSignature) {
      runSignaturePipeline(rawSignature, { width: p.w, height: p.h, maxKB: p.maxKB });
    }
  };

  const handleSliderChange = (newKB) => {
    const val = Math.round(newKB);
    setMaxKbTarget(val);
    setMaxKbInput(String(val));
    setProcessedSignature(null);
  };

  const handleNumericInput = (text) => {
    setMaxKbInput(text);
    const parsed = parseInt(text.replace(/[^0-9]/g, ''), 10);
    if (!isNaN(parsed) && parsed > 0) {
      setMaxKbTarget(Math.min(200, Math.max(5, parsed)));
      setProcessedSignature(null);
    }
  };

  const handleManualProcess = async () => {
    const wNum = parseInt(targetWidth, 10);
    const hNum = parseInt(targetHeight, 10);
    if (isNaN(wNum) || wNum < 40 || isNaN(hNum) || hNum < 20) {
      Alert.alert('Invalid Size', 'Minimum supported size is 40×20 px.');
      return;
    }
    await runSignaturePipeline(rawSignature);
  };

  const handleSaveAndShare = async (doShare = false) => {
    if (!processedSignature) return;

    try {
      const saved = await saveExportedFile(
        processedSignature.uri,
        'formfit_signature',
        'jpg'
      );

      await addRecentFile({
        fileName: saved.fileName,
        uri: saved.uri,
        tool: 'signature',
        sizeBytes: saved.sizeBytes,
        sizeFormatted: saved.sizeFormatted,
        format: 'jpg',
        width: processedSignature.width,
        height: processedSignature.height,
      });

      if (doShare) {
        await shareFile(saved.uri, 'image/jpeg', 'Share Signature');
      } else {
        Alert.alert(
          'Signature Saved',
          `Saved ${saved.fileName} (${saved.sizeFormatted}). Ready for portal upload.`,
          [
            {
              text: 'Save to Downloads / Share',
              onPress: () => shareFile(saved.uri, 'image/jpeg', 'Save or Share Signature'),
            },
            {
              text: 'View in My Docs',
              onPress: () => router.push('/(tabs)/files'),
            },
            { text: 'Done', style: 'cancel' },
          ]
        );
      }

      const op = await trackOperation(null, 'signature_clean');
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

  // Dynamic paper preview geometry matching target signature ratio
  const parsedW = parseInt(targetWidth, 10) || 140;
  const parsedH = parseInt(targetHeight, 10) || 60;
  const sigRatio = Math.max(1.1, Math.min(3.5, parsedW / parsedH));
  const paperBoxW = 280;
  const paperBoxH = Math.max(84, Math.min(168, Math.round(paperBoxW / sigRatio)));

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="Signature Studio"
        subtitle="Ink clean & portal fit"
        showBack
        rightAction={
          rawSignature ? (
            <TouchableOpacity
              onPress={() => {
                setRawSignature(null);
                setProcessedSignature(null);
              }}
              style={[styles.headerActionBtn, { backgroundColor: theme.surface }, shadows.subtle]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="trash-outline" size={17} color={theme.danger} />
            </TouchableOpacity>
          ) : null
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!rawSignature ? (
          <View style={[styles.emptySheet, { backgroundColor: theme.surface }, shadows.card]}>
            <View style={[styles.emptyIconCircle, { backgroundColor: isDark ? 'rgba(8,145,178,0.2)' : '#E0F7FA' }]}>
              <MaterialCommunityIcons name="draw-pen" size={32} color="#0891B2" />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Import or Photograph Signature</Text>
            <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              Removes paper shadows automatically and fits exact portal pixel & KB limits.
            </Text>

            <View style={styles.emptyBtnRow}>
              <TouchableOpacity
                onPress={() => handlePick(false)}
                style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
                activeOpacity={0.85}
              >
                <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>Gallery</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handlePick(true)}
                style={[styles.secondaryActionBtn, { backgroundColor: theme.surfaceSubtle }]}
                activeOpacity={0.85}
              >
                <Ionicons name="camera-outline" size={18} color={theme.text} />
                <Text style={[styles.secondaryActionText, { color: theme.text }]}>Camera</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View>
            {/* 1. CLEAN PAPER STUDIO STAGE */}
            <View style={[styles.paperStageCard, { backgroundColor: theme.surface }, shadows.card]}>
              <View style={[styles.stageMat, { backgroundColor: isDark ? '#12131C' : '#EFF1F7' }]}>
                <View
                  style={[
                    styles.paperSheet,
                    {
                      width: paperBoxW,
                      height: paperBoxH,
                      backgroundColor: invertInk && previewMode === 'cleaned' && processedSignature ? '#111827' : '#FFFFFF',
                    },
                    shadows.subtle,
                  ]}
                >
                  <Image
                    source={{
                      uri:
                        previewMode === 'cleaned' && processedSignature
                          ? processedSignature.uri
                          : rawSignature.uri,
                    }}
                    style={[
                      styles.paperPreviewImage,
                      previewMode === 'original' && { transform: [{ rotate: `${rotateAngle}deg` }] },
                    ]}
                    resizeMode="contain"
                  />

                  {isProcessing && (
                    <View style={styles.busyOverlay}>
                      <ActivityIndicator size="small" color={theme.primary} />
                    </View>
                  )}
                </View>

                {/* Live output pill inside studio */}
                <View style={styles.stageBadgeRow}>
                  <View style={styles.stageMetaPill}>
                    <Text style={styles.stageMetaText}>
                      {processedSignature
                        ? `${processedSignature.width}×${processedSignature.height} px · ${processedSignature.sizeFormatted}`
                        : `Target ${parsedW}×${parsedH} px · ≤ ${maxKbTarget} KB`}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Floating Pill Bar: Original / Cleaned + Rotate / Replace */}
              <View style={styles.stageControlsRow}>
                {processedSignature ? (
                  <View style={[styles.segmentedTrack, { backgroundColor: theme.surfaceSubtle }]}>
                    <TouchableOpacity
                      onPress={() => setPreviewMode('original')}
                      style={[
                        styles.segmentedItem,
                        previewMode === 'original' && [
                          { backgroundColor: isDark ? theme.primary : theme.surface },
                          shadows.subtle,
                        ],
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentedText,
                          { color: previewMode === 'original' ? (isDark ? '#FFF' : theme.text) : theme.textSecondary },
                        ]}
                      >
                        Original
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setPreviewMode('cleaned')}
                      style={[
                        styles.segmentedItem,
                        previewMode === 'cleaned' && [
                          { backgroundColor: isDark ? theme.primary : theme.surface },
                          shadows.subtle,
                        ],
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentedText,
                          { color: previewMode === 'cleaned' ? (isDark ? '#FFF' : theme.text) : theme.textSecondary },
                        ]}
                      >
                        Ink Cleaned
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={{ flex: 1 }} />
                )}

                <View style={styles.quickMiniActions}>
                  <TouchableOpacity
                    onPress={() => {
                      const next = (rotateAngle + 90) % 360;
                      setRotateAngle(next);
                      setProcessedSignature(null);
                      runSignaturePipeline(rawSignature, { rotate: next });
                    }}
                    style={[styles.iconPillBtn, { backgroundColor: theme.surfaceSubtle }]}
                  >
                    <Ionicons name="refresh-outline" size={16} color={theme.text} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handlePick(false)}
                    style={[styles.iconPillBtn, { backgroundColor: theme.surfaceSubtle }]}
                  >
                    <Ionicons name="swap-horizontal-outline" size={16} color={theme.text} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* 2. PRESETS RAIL */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetsRail}
            >
              {SIGNATURE_PRESETS.map((p) => {
                const active = targetWidth === String(p.w) && targetHeight === String(p.h);
                return (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => handleApplyPreset(p)}
                    activeOpacity={0.82}
                    style={[
                      styles.presetPill,
                      { backgroundColor: active ? theme.primary : theme.surface },
                      shadows.subtle,
                    ]}
                  >
                    <Text style={[styles.presetPillTitle, { color: active ? '#FFFFFF' : theme.text }]}>
                      {p.label}
                    </Text>
                    <Text
                      style={[
                        styles.presetPillSub,
                        { color: active ? 'rgba(255,255,255,0.82)' : theme.textSecondary },
                      ]}
                    >
                      {p.sub} · ≤{p.maxKB}KB
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* 3. BORDERLESS ADJUSTMENT SHEET */}
            <View style={[styles.controlsSheet, { backgroundColor: theme.surface }, shadows.card]}>
              {/* Pixel Size Row */}
              <View style={styles.dimRow}>
                <View style={styles.dimCol}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Width (px)</Text>
                  <TextInput
                    value={targetWidth}
                    onChangeText={(val) => {
                      setTargetWidth(val);
                      setProcessedSignature(null);
                    }}
                    keyboardType="number-pad"
                    style={[styles.cleanInput, { backgroundColor: theme.inputBg, color: theme.text }]}
                  />
                </View>

                <View style={styles.dimCol}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Height (px)</Text>
                  <TextInput
                    value={targetHeight}
                    onChangeText={(val) => {
                      setTargetHeight(val);
                      setProcessedSignature(null);
                    }}
                    keyboardType="number-pad"
                    style={[styles.cleanInput, { backgroundColor: theme.inputBg, color: theme.text }]}
                  />
                </View>
              </View>

              {/* Max Size KB */}
              <View style={styles.blockGap}>
                <View style={styles.sliderTopRow}>
                  <Text style={[styles.controlTitle, { color: theme.text }]}>Max File Size</Text>
                  <View style={[styles.kbValueChip, { backgroundColor: theme.inputBg }]}>
                    <TextInput
                      value={maxKbInput}
                      onChangeText={handleNumericInput}
                      keyboardType="number-pad"
                      style={[styles.kbValueInput, { color: theme.primary }]}
                      maxLength={3}
                    />
                    <Text style={[styles.kbUnitText, { color: theme.textSecondary }]}>KB</Text>
                  </View>
                </View>
                <CustomSlider
                  min={5}
                  max={100}
                  step={5}
                  value={maxKbTarget}
                  onChange={handleSliderChange}
                  unit="KB"
                />
              </View>

              {/* Paper Whitening Threshold */}
              <View style={styles.blockGap}>
                <View style={styles.sliderTopRow}>
                  <Text style={[styles.controlTitle, { color: theme.text }]}>Paper Cleanup</Text>
                  <Text style={[styles.sliderBadgeValue, { color: theme.primary }]}>{threshold}%</Text>
                </View>
                <CustomSlider
                  min={20}
                  max={90}
                  step={5}
                  value={threshold}
                  onChange={(v) => {
                    setThreshold(Math.round(v));
                    setProcessedSignature(null);
                  }}
                  unit="%"
                />
              </View>

              {/* Ink Contrast Segmented Track */}
              <View style={styles.blockGap}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary, marginBottom: 8 }]}>
                  Ink Contrast
                </Text>
                <View style={[styles.segmentedTrackWide, { backgroundColor: theme.surfaceSubtle }]}>
                  {['normal', 'high', 'maximum'].map((lvl) => {
                    const selected = contrastLevel === lvl;
                    return (
                      <TouchableOpacity
                        key={lvl}
                        onPress={() => {
                          setContrastLevel(lvl);
                          setProcessedSignature(null);
                        }}
                        style={[
                          styles.segmentedItemWide,
                          selected && [
                            { backgroundColor: isDark ? theme.primary : theme.surface },
                            shadows.subtle,
                          ],
                        ]}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.segmentedText,
                            { color: selected ? (isDark ? '#FFF' : theme.text) : theme.textSecondary },
                          ]}
                        >
                          {lvl.charAt(0).toUpperCase() + lvl.slice(1)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Inset Divider + Invert Toggle */}
              <View style={[styles.hairline, { backgroundColor: theme.border }]} />

              <View style={styles.invertSwitchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.controlTitle, { color: theme.text }]}>Invert Ink & Paper</Text>
                  <Text style={[styles.controlSub, { color: theme.textSecondary }]}>
                    For white chalk/pen signatures on dark paper
                  </Text>
                </View>
                <Switch
                  value={invertInk}
                  onValueChange={(v) => {
                    setInvertInk(v);
                    setProcessedSignature(null);
                  }}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <TouchableOpacity
                onPress={handleManualProcess}
                disabled={isProcessing}
                style={[styles.applyCtaBtn, { backgroundColor: theme.primary }, isProcessing && { opacity: 0.78 }]}
                activeOpacity={0.86}
              >
                {isProcessing ? (
                  <View style={styles.btnRowCenter}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.applyCtaText}>Cleaning Ink...</Text>
                  </View>
                ) : (
                  <View style={styles.btnRowCenter}>
                    <Ionicons name="sparkles" size={17} color="#FFFFFF" />
                    <Text style={styles.applyCtaText}>Apply Ink Clean & Fit ≤ {maxKbTarget} KB</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {/* 4. EXPORT SHEET */}
            {processedSignature && (
              <View style={[styles.exportSheet, { backgroundColor: theme.surface }, shadows.card]}>
                <View style={styles.exportStatusRow}>
                  <View
                    style={[
                      styles.statusDotIcon,
                      { backgroundColor: processedSignature.validated ? theme.successBg : '#FEF3C7' },
                    ]}
                  >
                    <Ionicons
                      name={processedSignature.validated ? 'checkmark' : 'alert-outline'}
                      size={18}
                      color={processedSignature.validated ? theme.success : '#D97706'}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.exportTitle, { color: theme.text }]}>
                      {processedSignature.validated ? 'Portal-Ready Signature' : 'Smallest Readable Output'}
                    </Text>
                    <Text style={[styles.exportSub, { color: theme.textSecondary }]}>
                      {processedSignature.width}×{processedSignature.height} px · {processedSignature.dpi || 300} DPI · {processedSignature.sizeFormatted}
                    </Text>
                  </View>
                </View>

                <View style={styles.exportBtnRow}>
                  <TouchableOpacity
                    onPress={() => handleSaveAndShare(false)}
                    style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                    activeOpacity={0.86}
                  >
                    <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>Save Signature</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleSaveAndShare(true)}
                    style={[styles.shareBtn, { backgroundColor: theme.surfaceSubtle }]}
                    activeOpacity={0.86}
                  >
                    <Ionicons name="share-social-outline" size={17} color={theme.text} />
                    <Text style={[styles.shareBtnText, { color: theme.text }]}>Share</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <ImageFilterBridge ref={bridgeRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: 8,
    paddingBottom: 32,
  },

  // Empty State
  emptySheet: {
    borderRadius: 24,
    paddingVertical: 40,
    paddingHorizontal: 22,
    alignItems: 'center',
    marginTop: 8,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 24,
  },
  emptyBtnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: 14,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: 14,
  },
  secondaryActionText: {
    fontSize: 14,
    fontWeight: '700',
  },

  // Paper Studio Stage
  paperStageCard: {
    borderRadius: 22,
    padding: 14,
    marginBottom: 14,
  },
  stageMat: {
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paperSheet: {
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  paperPreviewImage: {
    width: '94%',
    height: '90%',
  },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageBadgeRow: {
    marginTop: 12,
  },
  stageMetaPill: {
    backgroundColor: 'rgba(17, 24, 39, 0.82)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  stageMetaText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  stageControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 10,
  },
  segmentedTrack: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
  },
  segmentedItem: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  quickMiniActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconPillBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Presets Rail
  presetsRail: {
    gap: 8,
    paddingBottom: 14,
  },
  presetPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 15,
  },
  presetPillTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  presetPillSub: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },

  // Controls Sheet
  controlsSheet: {
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
  },
  dimRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 18,
  },
  dimCol: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  cleanInput: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '700',
  },
  blockGap: {
    marginBottom: 16,
  },
  sliderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  controlTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  controlSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  kbValueChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 34,
    gap: 4,
  },
  kbValueInput: {
    fontSize: 14,
    fontWeight: '800',
    minWidth: 26,
    textAlign: 'right',
    paddingVertical: 0,
  },
  kbUnitText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sliderBadgeValue: {
    fontSize: 13,
    fontWeight: '800',
  },
  segmentedTrackWide: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
  },
  segmentedItemWide: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 11,
    alignItems: 'center',
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
  },
  invertSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  applyCtaBtn: {
    height: 50,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnRowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  applyCtaText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },

  // Export Sheet
  exportSheet: {
    borderRadius: 22,
    padding: 18,
    marginBottom: 12,
  },
  exportStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  statusDotIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  exportSub: {
    fontSize: 12,
    marginTop: 2,
  },
  exportBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  saveBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 13,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  shareBtn: {
    flex: 0.7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 13,
  },
  shareBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
