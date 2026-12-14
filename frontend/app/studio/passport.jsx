import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import {
  pickImageFromGallery,
  captureImageWithCamera,
  processImage,
} from '../../src/services/imageProcessor';
import { generatePassportPrintSheet } from '../../src/services/pdfEngine';
import { saveExportedFile, shareFile } from '../../src/utils/fileUtils';
import { trackOperation, showRewardedAd } from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import Button from '../../src/components/common/Button';
import ImageFilterBridge from '../../src/components/common/ImageFilterBridge';
import { shadows, radius } from '../../src/theme';

const PASSPORT_PRESETS = [
  {
    id: 'us',
    country: 'United States',
    flag: '🇺🇸',
    label: 'US Passport / Visa (2×2 in)',
    widthCm: 5.08,
    heightCm: 5.08,
    dpi: 300,
    bg: '#FFFFFF',
    notes: '2×2 inches (51×51 mm). Head height between 25–35 mm. White backdrop.',
  },
  {
    id: 'in',
    country: 'India',
    flag: '🇮🇳',
    label: 'India Passport / Seva (3.5×4.5 cm)',
    widthCm: 3.5,
    heightCm: 4.5,
    dpi: 300,
    bg: '#FFFFFF',
    notes: '35×45 mm. 70–80% face coverage. Pure white background, ears visible.',
  },
  {
    id: 'schengen',
    country: 'Schengen / EU',
    flag: '🇪🇺',
    label: 'Schengen Visa (3.5×4.5 cm)',
    widthCm: 3.5,
    heightCm: 4.5,
    dpi: 300,
    bg: '#F1F5F9',
    notes: '35×45 mm. Light gray or cream background. Neutral expression.',
  },
  {
    id: 'uk',
    country: 'United Kingdom',
    flag: '🇬🇧',
    label: 'UK Passport (3.5×4.5 cm)',
    widthCm: 3.5,
    heightCm: 4.5,
    dpi: 300,
    bg: '#F8FAFC',
    notes: '35×45 mm. Plain light grey or cream background. No shadows.',
  },
  {
    id: 'ca',
    country: 'Canada',
    flag: '🇨🇦',
    label: 'Canada Passport (5.0×7.0 cm)',
    widthCm: 5.0,
    heightCm: 7.0,
    dpi: 300,
    bg: '#FFFFFF',
    notes: '50×70 mm. Face length between 31–36 mm. Uniform white backdrop.',
  },
  {
    id: 'au',
    country: 'Australia',
    flag: '🇦🇺',
    label: 'Australia Passport (3.5×4.5 cm)',
    widthCm: 3.5,
    heightCm: 4.5,
    dpi: 300,
    bg: '#F1F5F9',
    notes: '35×45 mm. 32–36 mm crown to chin. Plain light background.',
  },
  {
    id: 'ae',
    country: 'UAE / Dubai',
    flag: '🇦🇪',
    label: 'UAE Visa (4.0×6.0 cm)',
    widthCm: 4.0,
    heightCm: 6.0,
    dpi: 300,
    bg: '#FFFFFF',
    notes: '40×60 mm. Standard UAE residency/visit visa biometric format.',
  },
];

export default function PassportStudioScreen() {
  const { theme, isDark } = useTheme();
  const { addRecentFile } = useStorage();
  const { isPremium } = usePremium();
  const router = useRouter();
  const bridgeRef = useRef(null);

  const [selectedPreset, setSelectedPreset] = useState(PASSPORT_PRESETS[1]); // Default to India
  const [sourceImage, setSourceImage] = useState(null);
  const [rotateAngle, setRotateAngle] = useState(0);
  const [printCopies, setPrintCopies] = useState(1); // 1, 4, 6, 8
  const [paperSize, setPaperSize] = useState('A4'); // 'A4' | '4x6'
  const [fitMode, setFitMode] = useState('fill'); // 'fill' | 'fit'
  const [verticalFocus, setVerticalFocus] = useState(0.2);
  const [zoom, setZoom] = useState(1.0);
  const [showGuide, setShowGuide] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [exportedResult, setExportedResult] = useState(null);
  const [savedPdfSheet, setSavedPdfSheet] = useState(null);

  const handlePick = async (fromCamera = false) => {
    try {
      const img = fromCamera
        ? await captureImageWithCamera()
        : await pickImageFromGallery();
      if (img) {
        setSourceImage(img);
        setExportedResult(null);
        setSavedPdfSheet(null);
        setRotateAngle(0);
      }
    } catch (err) {
      Alert.alert('Selection Error', err.message);
    }
  };

  const handleProcess = async () => {
    if (!sourceImage) {
      Alert.alert('No Photo', 'Please take or choose a portrait photo.');
      return;
    }

    try {
      setIsProcessing(true);

      const result = await processImage({
        sourceUri: sourceImage.uri,
        rotateDegrees: rotateAngle,
        targetWidth: selectedPreset.widthCm,
        targetHeight: selectedPreset.heightCm,
        unit: 'cm',
        dpi: selectedPreset.dpi,
        format: 'jpg',
        quality: 0.95,
        fitMode,
        backgroundColor: selectedPreset.bg,
        zoom,
        verticalFocus,
        canvasBridge: bridgeRef.current,
      });

      setExportedResult(result);
      setSavedPdfSheet(null);
    } catch (err) {
      Alert.alert('Processing Failed', err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSave = async (doShare = false) => {
    if (!exportedResult) return;

    try {
      if (printCopies > 1) {
        const effectivePaper = printCopies > 6 ? 'A4' : paperSize;
        const pdfSheet = await generatePassportPrintSheet({
          photoUri: exportedResult.uri,
          widthCm: selectedPreset.widthCm,
          heightCm: selectedPreset.heightCm,
          copies: printCopies,
          paperSize: effectivePaper,
        });

        const saved = await saveExportedFile(
          pdfSheet.uri,
          `formfit_${selectedPreset.id}_sheet_${printCopies}`,
          'pdf'
        );

        await addRecentFile({
          fileName: saved.fileName,
          uri: saved.uri,
          tool: 'passport',
          sizeBytes: saved.sizeBytes,
          sizeFormatted: saved.sizeFormatted,
          format: 'pdf',
        });
        setSavedPdfSheet(saved);

        if (doShare) {
          await shareFile(saved.uri, 'application/pdf', 'Share Passport Photo Sheet');
        } else {
          Alert.alert(
            'Print Sheet Saved',
            `Single-page ${effectivePaper} sheet with ${printCopies} cut-guided photos saved (${saved.sizeFormatted}).`,
            [
              {
                text: 'View Sheet PDF',
                onPress: () =>
                  router.push({
                    pathname: '/studio/pdf-viewer',
                    params: { uri: saved.uri, name: saved.fileName },
                  }),
              },
              {
                text: 'Share / Print',
                onPress: () => shareFile(saved.uri, 'application/pdf', 'Save or Share Sheet'),
              },
              { text: 'Done', style: 'cancel' },
            ]
          );
        }
      } else {
        const saved = await saveExportedFile(
          exportedResult.uri,
          `formfit_${selectedPreset.id}_photo`,
          'jpg'
        );

        await addRecentFile({
          fileName: saved.fileName,
          uri: saved.uri,
          tool: 'passport',
          sizeBytes: saved.sizeBytes,
          sizeFormatted: saved.sizeFormatted,
          format: 'jpg',
          width: exportedResult.width,
          height: exportedResult.height,
        });

        if (doShare) {
          await shareFile(saved.uri, 'image/jpeg', 'Share Passport Photo');
        } else {
          Alert.alert(
            'Photo Saved',
            `Standard ${selectedPreset.widthCm}×${selectedPreset.heightCm} cm photo saved (${saved.sizeFormatted}). Available in My Files.`,
            [
              {
                text: 'Save to Downloads / Share',
                onPress: () => shareFile(saved.uri, 'image/jpeg', 'Save or Share Photo'),
              },
              {
                text: 'View in My Files',
                onPress: () => router.push('/(tabs)/files'),
              },
              { text: 'Done', style: 'cancel' },
            ]
          );
        }
      }

      const op = await trackOperation(null, 'passport_photo');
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

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="Passport Photo Maker"
        subtitle="Consular biometric specifications & printable sheets"
        showBack
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ================================================================= */}
        {/* 1. COUNTRY STANDARD PICKER (HORIZONTAL SCROLL) */}
        {/* ================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionOverline, { color: theme.textMuted }]}>CONSULAR COUNTRY SPECIFICATION</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.countryScroll}>
          {PASSPORT_PRESETS.map((preset) => {
            const isSelected = selectedPreset.id === preset.id;
            return (
              <TouchableOpacity
                key={preset.id}
                onPress={() => {
                  setSelectedPreset(preset);
                  setExportedResult(null);
                  setSavedPdfSheet(null);
                }}
                activeOpacity={0.8}
                style={[
                  styles.countryCard,
                  {
                    backgroundColor: isSelected ? theme.primary : theme.surface,
                  },
                ]}
              >
                <View style={styles.countryTopRow}>
                  <Text style={styles.countryFlag}>{preset.flag}</Text>
                  <View
                    style={[
                      styles.countryDpiPill,
                      {
                        backgroundColor: isSelected ? 'rgba(255,255,255,0.2)' : theme.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.countryDpiText,
                        { color: isSelected ? '#FFFFFF' : theme.textSecondary },
                      ]}
                    >
                      300 DPI
                    </Text>
                  </View>
                </View>

                <Text
                  style={[
                    styles.countryName,
                    { color: isSelected ? '#FFFFFF' : theme.text },
                  ]}
                  numberOfLines={1}
                >
                  {preset.country}
                </Text>
                <Text
                  style={[
                    styles.countryDims,
                    { color: isSelected ? 'rgba(255,255,255,0.85)' : theme.textSecondary },
                  ]}
                >
                  {preset.widthCm} × {preset.heightCm} cm
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Consular Specification Callout */}
        <View style={[styles.specNoticeCard, { backgroundColor: theme.surface }]}>
          <View style={styles.specNoticeIconBox}>
            <Ionicons name="information-circle" size={18} color={theme.primary} />
          </View>
          <View style={styles.specNoticeTextCol}>
            <Text style={[styles.specNoticeTitle, { color: theme.text }]}>{selectedPreset.label}</Text>
            <Text style={[styles.specNoticeDesc, { color: theme.textSecondary }]}>
              {selectedPreset.notes}
            </Text>
          </View>
        </View>

        {/* ================================================================= */}
        {/* 2. PHOTO CANVAS / SELECTION */}
        {/* ================================================================= */}
        {!sourceImage ? (
          <View style={[styles.uploadDropZone, { backgroundColor: theme.surface }]}>
            <View style={[styles.uploadIconCircle, { backgroundColor: theme.surfaceSubtle }]}>
              <Ionicons name="person-outline" size={38} color={theme.primary} />
            </View>
            <Text style={[styles.uploadHeading, { color: theme.text }]}>Load Portrait Photo</Text>
            <Text style={[styles.uploadSubheading, { color: theme.textSecondary }]}>
              Look directly at the camera with neutral expression, even lighting, and ears clearly visible.
            </Text>

            <View style={styles.uploadButtonsRow}>
              <TouchableOpacity
                onPress={() => handlePick(false)}
                activeOpacity={0.8}
                style={[styles.uploadActionBtn, { backgroundColor: theme.primary }]}
              >
                <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                <Text style={styles.uploadActionBtnText}>Choose Gallery</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handlePick(true)}
                activeOpacity={0.8}
                style={[styles.uploadActionBtn, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Ionicons name="camera-outline" size={18} color={theme.text} />
                <Text style={[styles.uploadActionBtnText, { color: theme.text }]}>Take Selfie</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          (() => {
            const presetAspect = selectedPreset.widthCm / selectedPreset.heightCm;
            const frameH = Math.min(276, Math.max(190, Math.round(230 / Math.max(0.55, presetAspect))));
            const frameW = Math.round(frameH * presetAspect);

            const getPreviewImageStyle = () => {
              if (exportedResult) {
                return { width: frameW, height: frameH };
              }
              const rotated = rotateAngle % 180 !== 0;
              const rawW = sourceImage?.width || 1000;
              const rawH = sourceImage?.height || 1000;
              const effW = rotated ? rawH : rawW;
              const effH = rotated ? rawW : rawH;
              const srcRatio = effW / effH;

              let dispEffW;
              let dispEffH;
              let left;
              let top;

              if (fitMode === 'fit') {
                const scale = Math.min(frameW / effW, frameH / effH);
                dispEffW = effW * scale;
                dispEffH = effH * scale;
                left = (frameW - dispEffW) / 2;
                top = (frameH - dispEffH) / 2;
              } else {
                const safeZoom = Math.max(1.0, Math.min(2.0, zoom || 1.0));
                if (srcRatio > presetAspect) {
                  dispEffH = frameH * safeZoom;
                  dispEffW = dispEffH * srcRatio;
                } else {
                  dispEffW = frameW * safeZoom;
                  dispEffH = dispEffW / srcRatio;
                }
                left = -(dispEffW - frameW) / 2;
                top = -(dispEffH - frameH) * verticalFocus;
              }

              const preW = rotated ? dispEffH : dispEffW;
              const preH = rotated ? dispEffW : dispEffH;
              const cx = left + dispEffW / 2;
              const cy = top + dispEffH / 2;

              return {
                position: 'absolute',
                left: cx - preW / 2,
                top: cy - preH / 2,
                width: preW,
                height: preH,
                transform: [{ rotate: `${rotateAngle}deg` }],
              };
            };

            return (
          <View>
            {/* Viewport Frame with Exact Country Aspect Box & Biometric Grid */}
            <View
              style={[
                styles.passportCanvasFrame,
                {
                  backgroundColor: isDark ? theme.surface : '#E8EBF2',
                },
              ]}
            >
              <View
                style={[
                  styles.aspectPreviewBox,
                  {
                    width: frameW,
                    height: frameH,
                    backgroundColor: selectedPreset.bg,
                  },
                ]}
              >
                <Image
                  source={{ uri: exportedResult ? exportedResult.uri : sourceImage.uri }}
                  style={getPreviewImageStyle()}
                  resizeMode={exportedResult ? 'contain' : 'cover'}
                />

                {/* Proportional Biometric Guide Overlay (Crown / Eye Axis / Chin / Oval) */}
                {showGuide && (
                  <View style={styles.biometricGuideLayer} pointerEvents="none">
                    <View style={[styles.guideCrownLine, { width: Math.round(frameW * 0.56) }]} />
                    <View
                      style={[
                        styles.guideOval,
                        {
                          width: Math.round(frameW * 0.62),
                          height: Math.round(frameH * 0.68),
                          borderRadius: Math.round(frameW * 0.31),
                        },
                      ]}
                    />
                    <View style={[styles.guideEyeAxisH, { width: Math.round(frameW * 0.44) }]} />
                    <View style={[styles.guideChinLine, { width: Math.round(frameW * 0.52) }]} />
                    <View style={[styles.guideCenterAxisV, { height: Math.round(frameH * 0.72) }]} />
                  </View>
                )}
              </View>

              {/* Dimensions & Resolution Pill */}
              <View style={styles.canvasPillBadge}>
                <Text style={styles.canvasPillBadgeText}>
                  {selectedPreset.widthCm}×{selectedPreset.heightCm} cm • {selectedPreset.dpi} DPI
                </Text>
              </View>
            </View>

            {/* Canvas Quick Actions Toolbar */}
            <View style={styles.canvasToolsRow}>
              <TouchableOpacity
                onPress={() => {
                  setRotateAngle((r) => (r + 90) % 360);
                  setExportedResult(null);
                  setSavedPdfSheet(null);
                }}
                style={[styles.canvasToolBtn, { backgroundColor: theme.surface }]}
                activeOpacity={0.75}
              >
                <Ionicons name="refresh-outline" size={16} color={theme.text} />
                <Text style={[styles.canvasToolBtnText, { color: theme.text }]}>Rotate 90°</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowGuide((prev) => !prev)}
                style={[
                  styles.canvasToolBtn,
                  {
                    backgroundColor: showGuide ? theme.badgeBg : theme.surface,
                  },
                ]}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons
                  name="face-man-profile"
                  size={16}
                  color={showGuide ? theme.primary : theme.text}
                />
                <Text
                  style={[
                    styles.canvasToolBtnText,
                    { color: showGuide ? theme.primary : theme.text },
                  ]}
                >
                  {showGuide ? 'Hide Guide' : 'Show Guide'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handlePick(false)}
                style={[styles.canvasToolBtn, { backgroundColor: theme.surface }]}
                activeOpacity={0.75}
              >
                <Ionicons name="swap-horizontal-outline" size={16} color={theme.text} />
                <Text style={[styles.canvasToolBtnText, { color: theme.text }]}>Change</Text>
              </TouchableOpacity>
            </View>

            {/* ================================================================= */}
            {/* 3. PRINT SHEET COPIES CONFIGURATION */}
            {/* ================================================================= */}
            <View style={[styles.printConfigCard, { backgroundColor: theme.surface }]}>
              {/* Portrait Framing Controls */}
              <Text style={[styles.framingSectionLabel, { color: theme.textMuted }]}>PORTRAIT FRAMING</Text>
              <View style={styles.framingControlsRow}>
                <TouchableOpacity
                  onPress={() => {
                    setFitMode((m) => (m === 'fill' ? 'fit' : 'fill'));
                    setExportedResult(null);
                    setSavedPdfSheet(null);
                  }}
                  style={[styles.framingControlBtn, { backgroundColor: theme.surfaceSubtle }]}
                >
                  <Ionicons name="scan-outline" size={14} color={theme.primary} />
                  <Text style={[styles.framingControlText, { color: theme.text }]}>
                    {fitMode === 'fill' ? 'Fill Frame' : 'Fit + Margin'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setVerticalFocus((v) => (v < 0.35 ? 0.5 : 0.2));
                    setExportedResult(null);
                    setSavedPdfSheet(null);
                  }}
                  style={[styles.framingControlBtn, { backgroundColor: theme.surfaceSubtle }]}
                >
                  <Ionicons name="person-outline" size={14} color={theme.primary} />
                  <Text style={[styles.framingControlText, { color: theme.text }]}>
                    Anchor: {verticalFocus < 0.35 ? 'Head' : 'Center'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setZoom((z) => (z < 1.15 ? 1.2 : z < 1.35 ? 1.4 : 1.0));
                    setExportedResult(null);
                    setSavedPdfSheet(null);
                  }}
                  style={[styles.framingControlBtn, { backgroundColor: theme.surfaceSubtle }]}
                >
                  <Ionicons name="search-outline" size={14} color={theme.primary} />
                  <Text style={[styles.framingControlText, { color: theme.text }]}>
                    {zoom.toFixed(1)}×
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.printCardHeader}>
                <Text style={[styles.printConfigTitle, { color: theme.text }]}>Printable Sheet Layout</Text>
                <Text style={[styles.printConfigSub, { color: theme.textSecondary }]}>
                  Single-page N-up sheet with dashed cut guides on 4×6 photo paper or A4
                </Text>
              </View>

              <View style={styles.copiesPillRow}>
                {[
                  { count: 1, label: 'Solo (1 Photo)' },
                  { count: 4, label: '4 Copies' },
                  { count: 6, label: '6 Copies' },
                  { count: 8, label: '8 Copies (A4)' },
                ].map((item) => {
                  const isCur = printCopies === item.count;
                  return (
                    <TouchableOpacity
                      key={item.count}
                      onPress={() => {
                        setPrintCopies(item.count);
                        if (item.count > 6) setPaperSize('A4');
                        setSavedPdfSheet(null);
                      }}
                      activeOpacity={0.8}
                      style={[
                        styles.copySelectPill,
                        {
                          backgroundColor: isCur ? theme.primary : theme.surfaceSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.copySelectPillText,
                          { color: isCur ? '#FFFFFF' : theme.textSecondary },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {printCopies > 1 && (
                <View style={styles.paperSizeRow}>
                  <TouchableOpacity
                    onPress={() => setPaperSize('A4')}
                    style={[
                      styles.paperSizeBtn,
                      {
                        backgroundColor: paperSize === 'A4' || printCopies > 6 ? theme.badgeBg : theme.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.paperSizeBtnText,
                        { color: paperSize === 'A4' || printCopies > 6 ? theme.primary : theme.textSecondary },
                      ]}
                    >
                      A4 Sheet (210×297 mm)
                    </Text>
                  </TouchableOpacity>

                  {printCopies <= 6 && (
                    <TouchableOpacity
                      onPress={() => setPaperSize('4x6')}
                      style={[
                        styles.paperSizeBtn,
                        {
                          backgroundColor: paperSize === '4x6' ? theme.badgeBg : theme.surfaceSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.paperSizeBtnText,
                          { color: paperSize === '4x6' ? theme.primary : theme.textSecondary },
                        ]}
                      >
                        4×6 Photo Paper
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              <TouchableOpacity
                onPress={handleProcess}
                disabled={isProcessing}
                activeOpacity={0.85}
                style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
              >
                <Ionicons name="sparkles" size={17} color="#FFFFFF" />
                <Text style={styles.primaryActionBtnText}>
                  {isProcessing
                    ? 'Formatting Biometric Photo...'
                    : exportedResult
                    ? 'Re-Generate Photo'
                    : 'Format Passport Photo'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* ================================================================= */}
            {/* 4. EXPORT & ACTIONS READY CARD */}
            {/* ================================================================= */}
            {exportedResult && (
              <View style={[styles.exportCard, { backgroundColor: theme.surface }]}>
                <View style={styles.exportHeader}>
                  <View style={[styles.checkIconBox, { backgroundColor: theme.successBg }]}>
                    <Ionicons name="checkmark-done" size={18} color={theme.success} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.exportTitle, { color: theme.text }]}>Passport Photo Ready</Text>
                    <Text style={[styles.exportSub, { color: theme.textSecondary }]}>
                      {printCopies > 1
                        ? `Ready-to-print ${printCopies}-photo PDF • ${selectedPreset.dpi} DPI`
                        : `${exportedResult.width}×${exportedResult.height} px • ${selectedPreset.dpi} DPI • ${exportedResult.sizeFormatted}`}
                    </Text>
                  </View>
                </View>

                <View style={styles.exportButtonsRow}>
                  <TouchableOpacity
                    onPress={() => handleSave(false)}
                    activeOpacity={0.8}
                    style={[styles.exportMainBtn, { backgroundColor: theme.primary }]}
                  >
                    <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.exportMainBtnText}>Save to Storage</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleSave(true)}
                    activeOpacity={0.8}
                    style={[styles.exportSecondaryBtn, { backgroundColor: theme.surfaceSubtle }]}
                  >
                    <Ionicons name="share-social-outline" size={18} color={theme.text} />
                    <Text style={[styles.exportSecondaryBtnText, { color: theme.text }]}>Share</Text>
                  </TouchableOpacity>
                </View>

                {savedPdfSheet && (
                  <TouchableOpacity
                    onPress={() =>
                      router.push({
                        pathname: '/studio/pdf-viewer',
                        params: { uri: savedPdfSheet.uri, name: savedPdfSheet.fileName },
                      })
                    }
                    activeOpacity={0.8}
                    style={[styles.viewSheetShortcut, { backgroundColor: theme.surfaceSubtle }]}
                  >
                    <Ionicons name="eye-outline" size={16} color={theme.primary} />
                    <Text style={[styles.viewSheetShortcutText, { color: theme.primary }]}>
                      Open Print Sheet in PDF Viewer →
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
            );
          })()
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
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  sectionHeaderRow: {
    marginBottom: 8,
  },
  sectionOverline: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },

  // Country cards
  countryScroll: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  countryCard: {
    width: 136,
    padding: 12,
    borderRadius: 18,
    marginRight: 10,
    ...shadows.subtle,
  },
  countryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  countryFlag: {
    fontSize: 20,
  },
  countryDpiPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  countryDpiText: {
    fontSize: 8.5,
    fontWeight: '700',
  },
  countryName: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  countryDims: {
    fontSize: 10.5,
    fontWeight: '500',
  },

  // Notice card
  specNoticeCard: {
    flexDirection: 'row',
    padding: 13,
    borderRadius: 16,
    marginBottom: 16,
    alignItems: 'flex-start',
    ...shadows.subtle,
  },
  specNoticeIconBox: {
    marginTop: 2,
    marginRight: 8,
  },
  specNoticeTextCol: {
    flex: 1,
  },
  specNoticeTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  specNoticeDesc: {
    fontSize: 11,
    lineHeight: 15,
  },

  // Upload drop zone
  uploadDropZone: {
    borderRadius: 22,
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    ...shadows.card,
  },
  uploadIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  uploadHeading: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 6,
    textAlign: 'center',
  },
  uploadSubheading: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  uploadButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  uploadActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
    gap: 6,
  },
  uploadActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // Canvas Viewport
  passportCanvasFrame: {
    height: 312,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    marginBottom: 10,
    ...shadows.card,
  },
  aspectPreviewBox: {
    overflow: 'hidden',
    borderRadius: 6,
    position: 'relative',
    ...shadows.subtle,
  },
  biometricGuideLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideOval: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(94, 53, 232, 0.55)',
  },
  guideCrownLine: {
    position: 'absolute',
    top: '14%',
    height: 1,
    backgroundColor: 'rgba(94, 53, 232, 0.4)',
  },
  guideChinLine: {
    position: 'absolute',
    bottom: '15%',
    height: 1,
    backgroundColor: 'rgba(94, 53, 232, 0.4)',
  },
  guideEyeAxisH: {
    position: 'absolute',
    top: '44%',
    height: 1,
    borderStyle: 'dotted',
    borderWidth: 0.5,
    borderColor: 'rgba(94, 53, 232, 0.35)',
  },
  guideCenterAxisV: {
    position: 'absolute',
    width: 1,
    backgroundColor: 'rgba(94, 53, 232, 0.28)',
  },
  canvasPillBadge: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  canvasPillBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  canvasToolsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  canvasToolBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 5,
    ...shadows.subtle,
  },
  canvasToolBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },

  // Print Config Card
  printConfigCard: {
    borderRadius: 22,
    padding: 16,
    marginBottom: 16,
    ...shadows.card,
  },
  printCardHeader: {
    marginBottom: 12,
  },
  printConfigTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  printConfigSub: {
    fontSize: 11.5,
  },
  copiesPillRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 14,
  },
  copySelectPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copySelectPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
    gap: 6,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  // Export card
  exportCard: {
    borderRadius: 22,
    padding: 16,
    marginBottom: 20,
    ...shadows.elevated,
  },
  exportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  checkIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  exportSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  exportButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  exportMainBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    gap: 6,
  },
  exportMainBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  exportSecondaryBtn: {
    flex: 0.8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    gap: 6,
  },
  exportSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  framingSectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  framingControlsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  framingControlBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 11,
  },
  framingControlText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  paperSizeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  paperSizeBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  paperSizeBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  viewSheetShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
    marginTop: 10,
  },
  viewSheetShortcutText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
