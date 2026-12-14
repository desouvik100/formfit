import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  TextInput,
  Alert,
  PanResponder,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { usePremium } from '../../src/context/PremiumContext';
import { usePresets } from '../../src/context/PresetsContext';
import {
  pickImageFromGallery,
  captureImageWithCamera,
  processImage,
} from '../../src/services/imageProcessor';
import { compressImageToTarget } from '../../src/services/imageCompressor';
import { saveExportedFile, shareFile } from '../../src/utils/fileUtils';
import { toPixels, fromPixels, UNITS, DEFAULT_DPI, DPI_OPTIONS } from '../../src/utils/unitConverter';
import {
  trackOperation,
  showRewardedAd,
  grantSessionFeatureUnlock,
  hasSessionFeatureUnlock,
  subscribeAdState,
} from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import ImageFilterBridge from '../../src/components/common/ImageFilterBridge';
import { shadows } from '../../src/theme';

const PURPOSE_PRESETS = [
  { id: 'passport', label: 'Passport', w: 3.5, h: 4.5, unit: UNITS.CM, dpi: 300, maxKB: 50, format: 'jpg' },
  { id: 'us_visa', label: 'US visa', w: 2.0, h: 2.0, unit: UNITS.INCH, dpi: 300, maxKB: null, format: 'jpg' },
  { id: 'square', label: 'Square', w: 5.0, h: 5.0, unit: UNITS.CM, dpi: 300, maxKB: null, format: 'jpg' },
  { id: 'ssc', label: 'SSC', w: 3.5, h: 4.5, unit: UNITS.CM, dpi: 300, maxKB: 50, format: 'jpg' },
  { id: 'custom', label: 'Custom', custom: true },
];

const FILE_SIZE_PILLS = [
  { label: '20 KB', value: 20 },
  { label: '50 KB', value: 50 },
  { label: '100 KB', value: 100 },
  { label: 'No limit', value: null },
];

const BG_BACKDROPS = [
  { label: 'White', hex: '#FFFFFF', border: '#CBD5E1' },
  { label: 'Blue', hex: '#E0F2FE', border: '#7DD3FC' },
  { label: 'Cream', hex: '#FEF9C3', border: '#FDE047' },
  { label: 'Slate', hex: '#F1F5F9', border: '#94A3B8' },
  { label: 'Obsidian', hex: '#0F172A', border: '#334155' },
];

const UNIT_OPTIONS = [
  { id: UNITS.CM, label: 'cm' },
  { id: UNITS.MM, label: 'mm' },
  { id: UNITS.INCH, label: 'inch' },
  { id: UNITS.PX, label: 'px' },
];

const clamp01 = (n) => Math.max(0.0, Math.min(1.0, n));
const clampZoom = (z) => Math.max(1.0, Math.min(2.5, Math.round(z * 100) / 100));

// Session-persisted accordion flag
let sessionAdvancedOpen = false;

export default function PhotoStudioScreen() {
  const router = useRouter();
  const { theme, isDark } = useTheme();
  const { addRecentFile } = useStorage();
  const { isPremium } = usePremium();
  const { getPresetById } = usePresets();
  const params = useLocalSearchParams();

  const bridgeRef = useRef(null);
  const undoTimerRef = useRef(null);
  const lastTapRef = useRef(0);

  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedPurposeId, setSelectedPurposeId] = useState('passport');
  const [rotateAngle, setRotateAngle] = useState(0);
  const [selectedUnit, setSelectedUnit] = useState(UNITS.CM);
  const [widthInput, setWidthInput] = useState('3.5');
  const [heightInput, setHeightInput] = useState('4.5');
  const [dpi, setDpi] = useState(DEFAULT_DPI);
  const [isAutoSize, setIsAutoSize] = useState(true);
  const [isAutoUnit, setIsAutoUnit] = useState(true);
  const [isAutoDpi, setIsAutoDpi] = useState(true);
  const [isAutoFormat, setIsAutoFormat] = useState(true);
  const [isAutoZoom, setIsAutoZoom] = useState(true);
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [format, setFormat] = useState('jpg');
  const [fitMode, setFitMode] = useState('fill'); // 'fill' | 'fit'
  const [verticalFocus, setVerticalFocus] = useState(0.22); // 0 top .. 1 bottom
  const [horizontalFocus, setHorizontalFocus] = useState(0.5); // 0 left .. 1 right
  const [zoom, setZoom] = useState(1.0);
  const [targetMaxKB, setTargetMaxKB] = useState(50);
  const [showBiometricGuide, setShowBiometricGuide] = useState(true);

  const [showAdvanced, setShowAdvanced] = useState(sessionAdvancedOpen);
  const [activeEditorRow, setActiveEditorRow] = useState(null); // 'size' | 'unit' | 'dpi' | 'format' | 'focus' | 'zoom' | null
  const [has600DpiSessionPass, setHas600DpiSessionPass] = useState(() =>
    hasSessionFeatureUnlock('dpi_600')
  );

  const [isProcessing, setIsProcessing] = useState(false);
  const [processedResult, setProcessedResult] = useState(null);
  const [previewMode, setPreviewMode] = useState('processed'); // 'processed' | 'original'
  const [showExportSheet, setShowExportSheet] = useState(false);
  const [undoBackup, setUndoBackup] = useState(null);

  useEffect(() => {
    const unsub = subscribeAdState(() => {
      setHas600DpiSessionPass(hasSessionFeatureUnlock('dpi_600'));
    });
    return () => {
      unsub();
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (params?.presetId) {
      const p = getPresetById(params.presetId);
      if (p) {
        setWidthInput(String(p.width));
        setHeightInput(String(p.height));
        setSelectedUnit(p.unit === 'inch' ? UNITS.INCH : p.unit || UNITS.CM);
        if (p.dpi) setDpi(p.dpi);
        if (p.backgroundColor) setBgColor(p.backgroundColor);
        if (p.format) setFormat(p.format);
        setTargetMaxKB(p.maxSizeKB || null);
        setIsAutoSize(true);
        setIsAutoUnit(true);
        setIsAutoDpi(true);
        setIsAutoFormat(true);
        setIsAutoZoom(true);

        if (p.id === 'preset_india_passport') setSelectedPurposeId('passport');
        else if (p.id === 'preset_us_passport') setSelectedPurposeId('us_visa');
        else if (p.id === 'preset_upsc_ssc_photo') setSelectedPurposeId('ssc');
        else setSelectedPurposeId('custom');

        setProcessedResult(null);
      }
    }
  }, [params?.presetId]);

  const handleToggleAdvanced = () => {
    setShowAdvanced((prev) => {
      const next = !prev;
      sessionAdvancedOpen = next;
      return next;
    });
  };

  const resetUndoBanner = () => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoBackup(null);
  };

  const handlePickGallery = async () => {
    try {
      const img = await pickImageFromGallery();
      if (img) {
        resetUndoBanner();
        setSelectedImage(img);
        setProcessedResult(null);
        setRotateAngle(0);
        setVerticalFocus(0.22);
        setHorizontalFocus(0.5);
        setZoom(1.0);
        setIsAutoZoom(true);
      }
    } catch (err) {
      Alert.alert('Permission error', err.message);
    }
  };

  const handleCaptureCamera = async () => {
    try {
      const img = await captureImageWithCamera();
      if (img) {
        resetUndoBanner();
        setSelectedImage(img);
        setProcessedResult(null);
        setRotateAngle(0);
        setVerticalFocus(0.22);
        setHorizontalFocus(0.5);
        setZoom(1.0);
        setIsAutoZoom(true);
      }
    } catch (err) {
      Alert.alert('Camera error', err.message);
    }
  };

  const handlePromptSource = () => {
    Alert.alert('Choose photo', 'Select a photo from your library or take a new one.', [
      { text: 'Choose from gallery', onPress: handlePickGallery },
      { text: 'Take photo', onPress: handleCaptureCamera },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleClearWithUndo = () => {
    if (!selectedImage) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);

    setUndoBackup({
      selectedImage,
      rotateAngle,
      verticalFocus,
      horizontalFocus,
      zoom,
      processedResult,
    });
    setSelectedImage(null);
    setProcessedResult(null);
    setRotateAngle(0);

    undoTimerRef.current = setTimeout(() => {
      setUndoBackup(null);
    }, 5500);
  };

  const handleUndoClear = () => {
    if (!undoBackup) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setSelectedImage(undoBackup.selectedImage);
    setRotateAngle(undoBackup.rotateAngle);
    setVerticalFocus(undoBackup.verticalFocus);
    setHorizontalFocus(undoBackup.horizontalFocus);
    setZoom(undoBackup.zoom);
    setProcessedResult(undoBackup.processedResult);
    setUndoBackup(null);
  };

  const handleApplyPurpose = (preset) => {
    setSelectedPurposeId(preset.id);
    if (preset.custom) {
      if (!showAdvanced) {
        sessionAdvancedOpen = true;
        setShowAdvanced(true);
      }
      setActiveEditorRow('size');
      return;
    }
    setWidthInput(String(preset.w));
    setHeightInput(String(preset.h));
    setSelectedUnit(preset.unit);
    setDpi(preset.dpi);
    setFormat(preset.format);
    setTargetMaxKB(preset.maxKB);
    setIsAutoSize(true);
    setIsAutoUnit(true);
    setIsAutoDpi(true);
    setIsAutoFormat(true);
    setProcessedResult(null);
  };

  const switchToCustomFromAdvanced = () => {
    if (selectedPurposeId !== 'custom') {
      setSelectedPurposeId('custom');
    }
  };

  const handleUnitChange = (nextUnit) => {
    if (nextUnit === selectedUnit) return;
    const curPxW = toPixels(widthInput, selectedUnit, dpi);
    const curPxH = toPixels(heightInput, selectedUnit, dpi);
    if (curPxW > 0 && curPxH > 0) {
      setWidthInput(String(fromPixels(curPxW, nextUnit, dpi)));
      setHeightInput(String(fromPixels(curPxH, nextUnit, dpi)));
    }
    setSelectedUnit(nextUnit);
    setIsAutoUnit(false);
    switchToCustomFromAdvanced();
    setProcessedResult(null);
  };

  const handleWatchRewardedFor600Dpi = async () => {
    const res = await showRewardedAd();
    if (res.rewarded || res.unavailable) {
      grantSessionFeatureUnlock('dpi_600');
      setHas600DpiSessionPass(true);
      setDpi(600);
      setIsAutoDpi(false);
      switchToCustomFromAdvanced();
      setProcessedResult(null);
      if (res.unavailable && __DEV__) {
        Alert.alert(
          '600 DPI unlocked for session',
          'Rewarded video preview unavailable in Expo Go; 600 DPI has been unlocked for this session.'
        );
      } else {
        Alert.alert('600 DPI unlocked', '600 DPI export is unlocked for your current session.');
      }
    }
  };

  const handleSelectDpi = (selectedDpi) => {
    if (selectedDpi !== 600 || isPremium || has600DpiSessionPass) {
      setDpi(selectedDpi);
      setIsAutoDpi(false);
      switchToCustomFromAdvanced();
      setProcessedResult(null);
      return;
    }

    Alert.alert(
      '600 DPI export',
      'Watch a short ad to unlock 600 DPI for this session, or upgrade to FormFit Pro.',
      [
        { text: 'Keep 300 DPI', style: 'cancel' },
        { text: 'Watch ad', onPress: handleWatchRewardedFor600Dpi },
        { text: 'Get Pro', onPress: () => router.push('/premium') },
      ]
    );
  };

  const handleRotate = () => {
    setRotateAngle((prev) => (prev + 90) % 360);
    setProcessedResult(null);
  };

  const handleProcessImage = async () => {
    if (!selectedImage) {
      handlePromptSource();
      return;
    }

    const wNum = parseFloat(widthInput);
    const hNum = parseFloat(heightInput);

    if (isNaN(wNum) || wNum <= 0 || isNaN(hNum) || hNum <= 0) {
      Alert.alert('Invalid size', 'Width and height must be positive numbers.');
      return;
    }

    const outPxW = toPixels(wNum, selectedUnit, dpi);
    const outPxH = toPixels(hNum, selectedUnit, dpi);
    if (outPxW < 24 || outPxH < 24) {
      Alert.alert(
        'Output too small',
        `Selected dimensions render to ${outPxW} × ${outPxH} px. Increase width, height, or unit.`
      );
      return;
    }
    if (outPxW > 6000 || outPxH > 6000) {
      Alert.alert(
        'Output too large',
        `Selected dimensions (${outPxW} × ${outPxH} px) exceed the 6000 px studio limit.`
      );
      return;
    }

    try {
      setIsProcessing(true);

      let result = await processImage({
        sourceUri: selectedImage.uri,
        rotateDegrees: rotateAngle,
        targetWidth: wNum,
        targetHeight: hNum,
        unit: selectedUnit,
        dpi,
        format,
        quality: 0.94,
        fitMode,
        backgroundColor: bgColor,
        zoom,
        verticalFocus,
        horizontalFocus,
        canvasBridge: bridgeRef.current,
      });

      let targetExceededWarning = null;
      if (targetMaxKB && result.sizeBytes > targetMaxKB * 1024) {
        const compressed = await compressImageToTarget({
          sourceUri: result.uri,
          targetKB: targetMaxKB,
          format,
          enforceMaxKBOnly: true,
          preserveDimensions: false,
          dpi,
        });
        result = {
          ...result,
          uri: compressed.uri,
          width: compressed.width || result.width,
          height: compressed.height || result.height,
          sizeBytes: compressed.compressedBytes || compressed.sizeBytes || result.sizeBytes,
          sizeFormatted: compressed.compressedFormatted || compressed.sizeFormatted || result.sizeFormatted,
          targetMaxKB,
        };
        if (compressed.achieved === false) {
          targetExceededWarning = `Compressed as close as possible (${result.sizeFormatted} vs ${targetMaxKB} KB limit). Try JPG format for smaller sizes.`;
        }
      }

      const finalResult = { ...result, targetExceededWarning };
      setProcessedResult(finalResult);
      setPreviewMode('processed');
      setShowExportSheet(true);

      // Show interstitial only after a successful export (frequency-capped inside adService)
      await trackOperation(null, 'photo_studio');
    } catch (error) {
      Alert.alert('Export failed', error.message || 'Unable to process photo.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveOrShare = async (doShare = false) => {
    if (!processedResult) return;

    try {
      const purposePrefix =
        selectedPurposeId === 'passport'
          ? 'passport_photo'
          : selectedPurposeId === 'us_visa'
          ? 'us_visa_photo'
          : selectedPurposeId === 'square'
          ? 'square_photo'
          : selectedPurposeId === 'ssc'
          ? 'ssc_photo'
          : 'photo_resize';

      const saved = await saveExportedFile(
        processedResult.uri,
        purposePrefix,
        processedResult.format
      );

      const displayLabel =
        selectedPurposeId === 'passport'
          ? 'Passport photo'
          : selectedPurposeId === 'us_visa'
          ? 'US visa photo'
          : selectedPurposeId === 'square'
          ? 'Square photo'
          : selectedPurposeId === 'ssc'
          ? 'SSC photo'
          : 'Resized photo';

      await addRecentFile({
        fileName: saved.fileName,
        displayName: displayLabel,
        uri: saved.uri,
        tool: 'photo',
        presetLabel: displayLabel,
        sizeBytes: saved.sizeBytes,
        sizeFormatted: saved.sizeFormatted,
        format: processedResult.format,
        width: processedResult.width,
        height: processedResult.height,
        dpi: processedResult.dpi || dpi,
      });

      setShowExportSheet(false);

      if (doShare) {
        await shareFile(
          saved.uri,
          `image/${processedResult.format === 'png' ? 'png' : 'jpeg'}`,
          'Share photo'
        );
      } else {
        Alert.alert(
          'Saved to your device',
          `${displayLabel} (${saved.sizeFormatted}) is saved in Docs.`,
          [
            { text: 'View in Docs', onPress: () => router.push('/(tabs)/files') },
            { text: 'Done', style: 'cancel' },
          ]
        );
      }
    } catch (err) {
      Alert.alert('Save failed', err.message);
    }
  };

  // Aspect & cover math
  const lastValidRatioRef = useRef(3.5 / 4.5);
  const computedPxW = toPixels(widthInput, selectedUnit, dpi);
  const computedPxH = toPixels(heightInput, selectedUnit, dpi);
  if (computedPxW > 0 && computedPxH > 0) {
    lastValidRatioRef.current = Math.max(0.4, Math.min(2.4, computedPxW / computedPxH));
  }

  const targetRatio = lastValidRatioRef.current;
  const maxStageW = 196;
  const maxStageH = 148;
  let previewFrameW = maxStageH * targetRatio;
  let previewFrameH = maxStageH;
  if (previewFrameW > maxStageW) {
    previewFrameW = maxStageW;
    previewFrameH = maxStageW / targetRatio;
  }
  previewFrameW = Math.max(72, Math.round(previewFrameW));
  previewFrameH = Math.max(72, Math.round(previewFrameH));

  const isShowingProcessed = Boolean(processedResult && previewMode === 'processed');
  const rotated90 = rotateAngle % 180 !== 0;
  const rawImgW = selectedImage?.width || 1000;
  const rawImgH = selectedImage?.height || 1000;
  const orientW = rotated90 ? rawImgH : rawImgW;
  const orientH = rotated90 ? rawImgW : rawImgH;
  const liveCoverScale = Math.max(previewFrameW / orientW, previewFrameH / orientH) * zoom;
  const liveDrawW = orientW * liveCoverScale;
  const liveDrawH = orientH * liveCoverScale;
  const overflowX = Math.max(0, liveDrawW - previewFrameW);
  const overflowY = Math.max(0, liveDrawH - previewFrameH);
  const liveOffsetX = -overflowX * horizontalFocus;
  const liveOffsetY = -overflowY * verticalFocus;

  const panStateRef = useRef({});
  panStateRef.current = {
    selectedImage,
    isShowingProcessed,
    fitMode,
    horizontalFocus,
    verticalFocus,
    overflowX,
    overflowY,
    zoom,
  };

  const gestureStartRef = useRef({
    focusX: 0.5,
    focusY: 0.22,
    startZoom: 1.0,
    pinchDist: null,
  });

  const stagePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () =>
        Boolean(panStateRef.current.selectedImage && !panStateRef.current.isShowingProcessed),
      onMoveShouldSetPanResponder: (_, gs) =>
        Boolean(panStateRef.current.selectedImage && !panStateRef.current.isShowingProcessed) &&
        (Math.abs(gs.dx) > 2 || Math.abs(gs.dy) > 2),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        const s = panStateRef.current;
        const touches = evt.nativeEvent?.touches || [];
        let pinchDist = null;
        if (touches.length >= 2) {
          pinchDist = Math.hypot(
            touches[1].pageX - touches[0].pageX,
            touches[1].pageY - touches[0].pageY
          );
        }
        gestureStartRef.current = {
          focusX: s.horizontalFocus,
          focusY: s.verticalFocus,
          startZoom: s.zoom,
          pinchDist,
        };
      },
      onPanResponderMove: (evt, gs) => {
        const s = panStateRef.current;
        if (s.fitMode !== 'fill') return;

        const touches = evt.nativeEvent?.touches || [];
        if (touches.length >= 2) {
          const dist = Math.hypot(
            touches[1].pageX - touches[0].pageX,
            touches[1].pageY - touches[0].pageY
          );
          if (!gestureStartRef.current.pinchDist) {
            gestureStartRef.current.pinchDist = dist;
            gestureStartRef.current.startZoom = s.zoom;
          } else if (gestureStartRef.current.pinchDist > 12) {
            const nextZ = clampZoom(
              gestureStartRef.current.startZoom * (dist / gestureStartRef.current.pinchDist)
            );
            setZoom(nextZ);
            setIsAutoZoom(false);
            setProcessedResult(null);
          }
          return;
        }

        let changed = false;
        if (s.overflowX > 2) {
          setHorizontalFocus(clamp01(gestureStartRef.current.focusX - gs.dx / s.overflowX));
          changed = true;
        }
        if (s.overflowY > 2) {
          setVerticalFocus(clamp01(gestureStartRef.current.focusY - gs.dy / s.overflowY));
          changed = true;
        }
        if (changed) {
          setProcessedResult(null);
        }
      },
      onPanResponderRelease: (_, gs) => {
        const wasTap = Math.abs(gs.dx) < 4 && Math.abs(gs.dy) < 4;
        if (wasTap && !gestureStartRef.current.pinchDist) {
          const now = Date.now();
          if (now - lastTapRef.current < 280) {
            setZoom(1.0);
            setHorizontalFocus(0.5);
            setVerticalFocus(0.22);
            setIsAutoZoom(true);
            setProcessedResult(null);
          }
          lastTapRef.current = now;
        }
        gestureStartRef.current.pinchDist = null;
      },
      onPanResponderTerminate: () => {
        gestureStartRef.current.pinchDist = null;
      },
    })
  ).current;

  const stageBg = isDark ? theme.surface : '#ECECEE';
  const pillActiveBg = isDark ? 'rgba(59, 130, 246, 0.24)' : '#CFE2FB';
  const pillActiveText = isDark ? '#93C5FD' : '#1D4ED8';
  const pillIdleBg = isDark ? theme.surface : '#FFFFFF';
  const pillIdleBorder = isDark ? theme.cardBorder : '#E5E7EB';
  const cropOutline = isDark ? '#60A5FA' : '#7CB3F9';
  const ctaBg = isDark ? '#F9FAFB' : '#09090B';
  const ctaText = isDark ? '#09090B' : '#FFFFFF';

  const bgRgb = isDark ? '13, 14, 20' : '244, 245, 249';

  const unitLabel = UNIT_OPTIONS.find((u) => u.id === selectedUnit)?.label || selectedUnit;
  const faceFocusLabel =
    Math.abs(horizontalFocus - 0.5) > 0.06
      ? 'Custom'
      : verticalFocus < 0.34
      ? 'Auto (face anchor)'
      : 'Center';

  const toggleEditorRow = (rowKey) => {
    setActiveEditorRow((prev) => (prev === rowKey ? null : rowKey));
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <Header
        title="Photo studio"
        subtitle="Resize and crop for forms"
        showBack
        rightAction={
          selectedImage ? (
            <TouchableOpacity
              onPress={handleClearWithUndo}
              style={[styles.headerTrashBtn, { backgroundColor: theme.dangerBg }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel="Remove photo"
            >
              <Ionicons name="trash-outline" size={18} color={theme.danger} />
            </TouchableOpacity>
          ) : null
        }
      />

      {/* ================================================================= */}
      {/* 1. FIXED PREVIEW STAGE (NEVER SCROLLS) */}
      {/* ================================================================= */}
      <View style={styles.fixedPreviewSection}>
        <View style={[styles.canvasStage, { backgroundColor: stageBg }]}>
          <View
            {...(selectedImage && !isShowingProcessed ? stagePanResponder.panHandlers : {})}
            style={styles.stageTouchSurface}
          >
            <View
              style={[
                styles.aspectPreviewBox,
                {
                  width: previewFrameW,
                  height: previewFrameH,
                  borderColor: cropOutline,
                  backgroundColor:
                    !selectedImage
                      ? isDark
                        ? theme.surfaceElevated
                        : '#FFFFFF'
                      : isShowingProcessed || fitMode === 'fit'
                      ? bgColor
                      : '#FFFFFF',
                },
              ]}
            >
              {!selectedImage ? (
                <TouchableOpacity
                  onPress={handlePromptSource}
                  activeOpacity={0.8}
                  style={styles.emptyFrameTouch}
                >
                  <Ionicons name="person-outline" size={32} color={theme.textMuted} />
                  <Text style={[styles.tapUploadHint, { color: theme.textMuted }]}>Tap to add photo</Text>
                </TouchableOpacity>
              ) : isShowingProcessed ? (
                <Image
                  source={{ uri: processedResult.uri }}
                  style={{ width: previewFrameW, height: previewFrameH }}
                  resizeMode="contain"
                />
              ) : fitMode === 'fit' ? (
                <Image
                  source={{ uri: selectedImage.uri }}
                  style={{
                    width: previewFrameW,
                    height: previewFrameH,
                    transform: [{ rotate: `${rotateAngle}deg` }],
                  }}
                  resizeMode="contain"
                />
              ) : (
                <View
                  style={{
                    position: 'absolute',
                    left: liveOffsetX,
                    top: liveOffsetY,
                    width: liveDrawW,
                    height: liveDrawH,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Image
                    source={{ uri: selectedImage.uri }}
                    style={{
                      width: rawImgW * liveCoverScale,
                      height: rawImgH * liveCoverScale,
                      transform: [{ rotate: `${rotateAngle}deg` }],
                    }}
                  />
                </View>
              )}

              {showBiometricGuide && (
                <View style={styles.biometricGuideOverlay} pointerEvents="none">
                  <View style={styles.biometricOval} />
                  <View style={styles.biometricCrownLine} />
                  <View style={styles.biometricChinLine} />
                </View>
              )}
            </View>
          </View>

          {/* Top-Left Compare Pill when exported */}
          {processedResult && (
            <View
              style={[
                styles.comparePillTrack,
                { backgroundColor: isDark ? theme.surfaceElevated : 'rgba(255,255,255,0.92)' },
              ]}
            >
              <TouchableOpacity
                onPress={() => setPreviewMode('original')}
                style={[styles.comparePillBtn, previewMode === 'original' && { backgroundColor: pillActiveBg }]}
              >
                <Text
                  style={[
                    styles.comparePillText,
                    { color: previewMode === 'original' ? pillActiveText : theme.textSecondary },
                  ]}
                >
                  Original
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setPreviewMode('processed')}
                style={[styles.comparePillBtn, previewMode === 'processed' && { backgroundColor: pillActiveBg }]}
              >
                <Text
                  style={[
                    styles.comparePillText,
                    { color: previewMode === 'processed' ? pillActiveText : theme.textSecondary },
                  ]}
                >
                  Output
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Top-Right Controls: Rotate + Guide on/off */}
          <View style={styles.stageTopRightRow}>
            <TouchableOpacity
              onPress={handleRotate}
              disabled={!selectedImage}
              activeOpacity={0.8}
              accessibilityLabel="Rotate photo"
              style={[
                styles.rotateCircleBtn,
                { backgroundColor: isDark ? theme.surfaceElevated : '#FFFFFF' },
                !selectedImage && { opacity: 0.55 },
              ]}
            >
              <Ionicons name="refresh-outline" size={16} color={theme.text} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setShowBiometricGuide((prev) => !prev)}
              activeOpacity={0.8}
              style={[
                styles.guideTogglePill,
                {
                  backgroundColor: showBiometricGuide
                    ? pillActiveBg
                    : isDark
                    ? theme.surfaceElevated
                    : '#FFFFFF',
                },
              ]}
            >
              <Text
                style={[
                  styles.guideToggleText,
                  { color: showBiometricGuide ? pillActiveText : theme.textSecondary },
                ]}
              >
                {showBiometricGuide ? 'Guide on' : 'Guide off'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Bottom-Left Dimensions + Output File Size Badge */}
          <TouchableOpacity
            disabled={!processedResult}
            onPress={() => processedResult && setShowExportSheet(true)}
            activeOpacity={0.85}
            style={[styles.pxBadgePill, { backgroundColor: isDark ? theme.surfaceElevated : '#FFFFFF' }]}
          >
            <Text style={[styles.pxBadgeText, { color: theme.text }]}>
              {isShowingProcessed
                ? `${processedResult.width} × ${processedResult.height} px · ${processedResult.sizeFormatted}`
                : `${computedPxW} × ${computedPxH} px`}
            </Text>
          </TouchableOpacity>

          {/* Bottom-Right Gesture Hint / Source Picker */}
          {selectedImage ? (
            <Text style={[styles.stageHintCaption, { color: theme.textSecondary }]} pointerEvents="none">
              {fitMode === 'fill' ? 'Drag and pinch to adjust' : 'Full photo padded'}
            </Text>
          ) : (
            <View style={styles.stagePickRow}>
              <TouchableOpacity onPress={handlePickGallery} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                <Text style={[styles.stagePickLink, { color: pillActiveText }]}>Gallery</Text>
              </TouchableOpacity>
              <Text style={{ color: theme.textMuted, fontSize: 11 }}>·</Text>
              <TouchableOpacity onPress={handleCaptureCamera} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                <Text style={[styles.stagePickLink, { color: pillActiveText }]}>Camera</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>

      {/* ================================================================= */}
      {/* 2. SCROLLABLE SETTINGS AREA BELOW PREVIEW */}
      {/* ================================================================= */}
      <ScrollView
        style={styles.settingsScroll}
        contentContainerStyle={styles.settingsScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* What's it for? Horizontal Preset Chips with Right-Edge Fade */}
        <Text style={[styles.sectionPrompt, { color: theme.textSecondary }]}>What's it for?</Text>
        <View style={styles.pillsFadeContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pillsRowContent}
          >
            {PURPOSE_PRESETS.map((preset) => {
              const active = selectedPurposeId === preset.id;
              return (
                <TouchableOpacity
                  key={preset.id}
                  onPress={() => handleApplyPurpose(preset)}
                  activeOpacity={0.8}
                  style={[
                    styles.choicePill,
                    {
                      backgroundColor: active ? pillActiveBg : pillIdleBg,
                      borderColor: active ? pillActiveBg : pillIdleBorder,
                      borderWidth: active ? 0 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.choicePillText, { color: active ? pillActiveText : theme.text }]}>
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.rightFadeWrap} pointerEvents="none">
            <View style={{ flex: 1, backgroundColor: `rgba(${bgRgb}, 0.15)` }} />
            <View style={{ flex: 1, backgroundColor: `rgba(${bgRgb}, 0.45)` }} />
            <View style={{ flex: 1, backgroundColor: `rgba(${bgRgb}, 0.78)` }} />
            <View style={{ flex: 1, backgroundColor: `rgba(${bgRgb}, 1)` }} />
          </View>
        </View>

        {/* Max file size */}
        <Text style={[styles.sectionPrompt, { color: theme.textSecondary }]}>Max file size</Text>
        <View style={styles.kbPillsWrap}>
          {FILE_SIZE_PILLS.map((opt) => {
            const active = targetMaxKB === opt.value;
            return (
              <TouchableOpacity
                key={opt.label}
                onPress={() => {
                  setTargetMaxKB(opt.value);
                  setProcessedResult(null);
                }}
                activeOpacity={0.8}
                style={[
                  styles.choicePill,
                  {
                    backgroundColor: active ? pillActiveBg : pillIdleBg,
                    borderColor: active ? pillActiveBg : pillIdleBorder,
                    borderWidth: active ? 0 : 1,
                  },
                ]}
              >
                <Text style={[styles.choicePillText, { color: active ? pillActiveText : theme.text }]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Framing */}
        <Text style={[styles.sectionPrompt, { color: theme.textSecondary }]}>Framing</Text>
        <View style={[styles.segmentedTrack, { backgroundColor: isDark ? theme.surface : '#EEEEF0' }]}>
          <TouchableOpacity
            onPress={() => {
              setFitMode('fill');
              setProcessedResult(null);
            }}
            activeOpacity={0.85}
            style={[
              styles.segmentedItem,
              fitMode === 'fill' && [
                styles.segmentedItemActive,
                { backgroundColor: isDark ? theme.surfaceElevated : '#FFFFFF' },
              ],
            ]}
          >
            <Text
              style={[
                styles.segmentedText,
                { color: fitMode === 'fill' ? theme.text : theme.textSecondary },
              ]}
            >
              Crop to fit
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              setFitMode('fit');
              setProcessedResult(null);
            }}
            activeOpacity={0.85}
            style={[
              styles.segmentedItem,
              fitMode === 'fit' && [
                styles.segmentedItemActive,
                { backgroundColor: isDark ? theme.surfaceElevated : '#FFFFFF' },
              ],
            ]}
          >
            <Text
              style={[
                styles.segmentedText,
                { color: fitMode === 'fit' ? theme.text : theme.textSecondary },
              ]}
            >
              Keep full photo
            </Text>
          </TouchableOpacity>
        </View>

        {fitMode === 'fit' && (
          <View style={styles.backdropInlineRow}>
            <Text style={[styles.backdropInlineLabel, { color: theme.textSecondary }]}>Margin fill</Text>
            <View style={styles.backdropDots}>
              {BG_BACKDROPS.map((bd) => (
                <TouchableOpacity
                  key={bd.hex}
                  onPress={() => {
                    setBgColor(bd.hex);
                    setProcessedResult(null);
                  }}
                  style={[
                    styles.backdropDot,
                    {
                      backgroundColor: bd.hex,
                      borderColor: bgColor === bd.hex ? pillActiveText : bd.border,
                      borderWidth: bgColor === bd.hex ? 2.5 : 1,
                    },
                  ]}
                />
              ))}
            </View>
          </View>
        )}

        {/* Collapsed-by-default Advanced Accordion */}
        <TouchableOpacity
          onPress={handleToggleAdvanced}
          activeOpacity={0.8}
          style={[
            styles.advancedHeaderCard,
            { backgroundColor: pillIdleBg, borderColor: pillIdleBorder },
          ]}
        >
          <View style={styles.advancedHeaderLeft}>
            <Ionicons name="options-outline" size={16} color={theme.text} />
            <Text style={[styles.advancedHeaderTitle, { color: theme.text }]}>Advanced</Text>
          </View>
          <Ionicons
            name={showAdvanced ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.textSecondary}
          />
        </TouchableOpacity>

        {showAdvanced && (
          <View style={styles.advancedTable}>
            {/* Size */}
            <TouchableOpacity
              onPress={() => toggleEditorRow('size')}
              activeOpacity={0.7}
              style={styles.kvRow}
            >
              <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Size</Text>
              <Text style={[styles.kvValue, { color: theme.text }]}>
                {widthInput || '0'} × {heightInput || '0'} {unitLabel}
                {isAutoSize && selectedPurposeId !== 'custom' ? ' (auto)' : ''}
              </Text>
            </TouchableOpacity>

            {activeEditorRow === 'size' && (
              <View style={[styles.inlineEditorPanel, { backgroundColor: theme.surfaceSubtle }]}>
                <View style={styles.dimInputsRow}>
                  <TextInput
                    value={widthInput}
                    onChangeText={(val) => {
                      setWidthInput(val);
                      setIsAutoSize(false);
                      switchToCustomFromAdvanced();
                      setProcessedResult(null);
                    }}
                    keyboardType="numeric"
                    placeholder="Width"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.dimInputBox, { backgroundColor: pillIdleBg, color: theme.text }]}
                  />
                  <TouchableOpacity
                    onPress={() => {
                      const prevW = widthInput;
                      setWidthInput(heightInput);
                      setHeightInput(prevW);
                      setIsAutoSize(false);
                      switchToCustomFromAdvanced();
                      setProcessedResult(null);
                    }}
                    style={[styles.swapBtn, { backgroundColor: pillIdleBg }]}
                    accessibilityLabel="Swap width and height"
                  >
                    <Ionicons name="swap-horizontal" size={16} color={pillActiveText} />
                  </TouchableOpacity>
                  <TextInput
                    value={heightInput}
                    onChangeText={(val) => {
                      setHeightInput(val);
                      setIsAutoSize(false);
                      switchToCustomFromAdvanced();
                      setProcessedResult(null);
                    }}
                    keyboardType="numeric"
                    placeholder="Height"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.dimInputBox, { backgroundColor: pillIdleBg, color: theme.text }]}
                  />
                </View>
              </View>
            )}

            {/* Unit */}
            <TouchableOpacity
              onPress={() => toggleEditorRow('unit')}
              activeOpacity={0.7}
              style={styles.kvRow}
            >
              <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Unit</Text>
              <Text style={[styles.kvValue, { color: theme.text }]}>
                {unitLabel}
                {isAutoUnit && selectedPurposeId !== 'custom' ? ' (auto)' : ''}
              </Text>
            </TouchableOpacity>

            {activeEditorRow === 'unit' && (
              <View style={[styles.inlinePillsRow, { backgroundColor: theme.surfaceSubtle }]}>
                {UNIT_OPTIONS.map((u) => {
                  const active = selectedUnit === u.id;
                  return (
                    <TouchableOpacity
                      key={u.id}
                      onPress={() => handleUnitChange(u.id)}
                      style={[
                        styles.inlineMiniPill,
                        { backgroundColor: active ? pillActiveBg : pillIdleBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.inlineMiniPillText,
                          { color: active ? pillActiveText : theme.text },
                        ]}
                      >
                        {u.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Resolution */}
            <TouchableOpacity
              onPress={() => toggleEditorRow('dpi')}
              activeOpacity={0.7}
              style={styles.kvRow}
            >
              <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Resolution</Text>
              <Text style={[styles.kvValue, { color: theme.text }]}>
                {dpi} DPI{isAutoDpi && selectedPurposeId !== 'custom' ? ' (auto)' : ''}
              </Text>
            </TouchableOpacity>

            {activeEditorRow === 'dpi' && (
              <View style={[styles.inlineEditorPanel, { backgroundColor: theme.surfaceSubtle }]}>
                <View style={styles.inlinePillsGrid}>
                  {DPI_OPTIONS.map((d) => {
                    const active = dpi === d;
                    return (
                      <TouchableOpacity
                        key={d}
                        onPress={() => handleSelectDpi(d)}
                        style={[
                          styles.inlineMiniPill,
                          { backgroundColor: active ? pillActiveBg : pillIdleBg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.inlineMiniPillText,
                            { color: active ? pillActiveText : theme.text },
                          ]}
                        >
                          {d}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Format */}
            <TouchableOpacity
              onPress={() => toggleEditorRow('format')}
              activeOpacity={0.7}
              style={styles.kvRow}
            >
              <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Format</Text>
              <Text style={[styles.kvValue, { color: theme.text }]}>
                {format.toUpperCase()}
                {isAutoFormat && selectedPurposeId !== 'custom' ? ' (auto)' : ''}
              </Text>
            </TouchableOpacity>

            {activeEditorRow === 'format' && (
              <View style={[styles.inlinePillsRow, { backgroundColor: theme.surfaceSubtle }]}>
                {['jpg', 'png'].map((fmt) => {
                  const active = format === fmt;
                  return (
                    <TouchableOpacity
                      key={fmt}
                      onPress={() => {
                        setFormat(fmt);
                        setIsAutoFormat(false);
                        switchToCustomFromAdvanced();
                        setProcessedResult(null);
                      }}
                      style={[
                        styles.inlineMiniPill,
                        { backgroundColor: active ? pillActiveBg : pillIdleBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.inlineMiniPillText,
                          { color: active ? pillActiveText : theme.text },
                        ]}
                      >
                        {fmt.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Face focus */}
            <TouchableOpacity
              onPress={() => toggleEditorRow('focus')}
              activeOpacity={0.7}
              style={styles.kvRow}
            >
              <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Face focus</Text>
              <Text style={[styles.kvValue, { color: theme.text }]}>{faceFocusLabel}</Text>
            </TouchableOpacity>

            {activeEditorRow === 'focus' && (
              <View style={[styles.inlinePillsRow, { backgroundColor: theme.surfaceSubtle }]}>
                <TouchableOpacity
                  onPress={() => {
                    setVerticalFocus(0.22);
                    setHorizontalFocus(0.5);
                    switchToCustomFromAdvanced();
                    setProcessedResult(null);
                  }}
                  style={[
                    styles.inlineMiniPill,
                    { backgroundColor: verticalFocus < 0.34 ? pillActiveBg : pillIdleBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.inlineMiniPillText,
                      { color: verticalFocus < 0.34 ? pillActiveText : theme.text },
                    ]}
                  >
                    Auto
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setVerticalFocus(0.5);
                    setHorizontalFocus(0.5);
                    switchToCustomFromAdvanced();
                    setProcessedResult(null);
                  }}
                  style={[
                    styles.inlineMiniPill,
                    { backgroundColor: verticalFocus >= 0.34 ? pillActiveBg : pillIdleBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.inlineMiniPillText,
                      { color: verticalFocus >= 0.34 ? pillActiveText : theme.text },
                    ]}
                  >
                    Center
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Zoom value inside Advanced */}
            <TouchableOpacity
              onPress={() => toggleEditorRow('zoom')}
              activeOpacity={0.7}
              style={styles.kvRow}
            >
              <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Zoom</Text>
              <Text style={[styles.kvValue, { color: theme.text }]}>
                {zoom.toFixed(1)}x{isAutoZoom && selectedPurposeId !== 'custom' ? ' (auto)' : ''}
              </Text>
            </TouchableOpacity>

            {activeEditorRow === 'zoom' && (
              <View style={[styles.inlinePillsRow, { backgroundColor: theme.surfaceSubtle }]}>
                <TouchableOpacity
                  onPress={() => {
                    setZoom((prev) => clampZoom(prev - 0.2));
                    setIsAutoZoom(false);
                    switchToCustomFromAdvanced();
                    setProcessedResult(null);
                  }}
                  style={[styles.inlineMiniPill, { backgroundColor: pillIdleBg }]}
                >
                  <Text style={[styles.inlineMiniPillText, { color: theme.text }]}>-</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setZoom(1.0);
                    setIsAutoZoom(true);
                    switchToCustomFromAdvanced();
                    setProcessedResult(null);
                  }}
                  style={[
                    styles.inlineMiniPill,
                    { backgroundColor: zoom === 1.0 ? pillActiveBg : pillIdleBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.inlineMiniPillText,
                      { color: zoom === 1.0 ? pillActiveText : theme.text },
                    ]}
                  >
                    Reset (1.0x)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setZoom((prev) => clampZoom(prev + 0.2));
                    setIsAutoZoom(false);
                    switchToCustomFromAdvanced();
                    setProcessedResult(null);
                  }}
                  style={[styles.inlineMiniPill, { backgroundColor: pillIdleBg }]}
                >
                  <Text style={[styles.inlineMiniPillText, { color: theme.text }]}>+</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Direct Rewarded Unlock inside Advanced */}
            {!isPremium && (
              <TouchableOpacity
                onPress={handleWatchRewardedFor600Dpi}
                disabled={has600DpiSessionPass}
                activeOpacity={0.8}
                style={[styles.rewardRowBtn, { backgroundColor: theme.surfaceSubtle, marginTop: 6 }]}
              >
                <Ionicons
                  name={has600DpiSessionPass ? 'checkmark-circle' : 'play-circle-outline'}
                  size={16}
                  color={has600DpiSessionPass ? theme.success : pillActiveText}
                />
                <Text
                  style={[
                    styles.rewardRowText,
                    { color: has600DpiSessionPass ? theme.success : pillActiveText },
                  ]}
                >
                  {has600DpiSessionPass
                    ? '600 DPI unlocked for this session'
                    : 'Watch an ad to unlock 600 DPI'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {/* ================================================================= */}
      {/* UNDO SNACKBAR AFTER CLEAR */}
      {/* ================================================================= */}
      {undoBackup && (
        <View style={styles.undoSnackbarWrap}>
          <View style={styles.undoSnackbar}>
            <Text style={styles.undoSnackbarText}>Photo cleared</Text>
            <TouchableOpacity onPress={handleUndoClear} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.undoSnackbarAction}>Undo</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ================================================================= */}
      {/* 3. PINNED BOTTOM EXPORT FOOTER (NO ADS) */}
      {/* ================================================================= */}
      <View
        style={[
          styles.pinnedFooter,
          { backgroundColor: theme.background, borderTopColor: theme.cardBorder },
        ]}
      >
        <TouchableOpacity
          onPress={handleProcessImage}
          disabled={isProcessing}
          activeOpacity={0.86}
          style={[styles.primaryExportBtn, { backgroundColor: ctaBg }]}
        >
          {isProcessing && <ActivityIndicator size="small" color={ctaText} />}
          <Text style={[styles.primaryExportText, { color: ctaText }]}>
            {isProcessing ? 'Exporting photo...' : 'Export photo'}
          </Text>
        </TouchableOpacity>
        <Text style={[styles.privacyFooterText, { color: theme.textMuted }]}>
          Processed on your device
        </Text>
      </View>

      {/* ================================================================= */}
      {/* EXPORT READY RESULT MODAL */}
      {/* ================================================================= */}
      {processedResult && showExportSheet && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => setShowExportSheet(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.exportSheetCard, { backgroundColor: theme.surface }]}>
              <View style={styles.exportHeader}>
                <View style={[styles.checkIconBox, { backgroundColor: theme.successBg }]}>
                  <Ionicons name="checkmark" size={18} color={theme.success} />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={[styles.exportReadyTitle, { color: theme.text }]}>
                    Final size: {processedResult.sizeFormatted}
                  </Text>
                  <Text style={[styles.exportReadyMeta, { color: theme.textSecondary }]}>
                    {processedResult.width} × {processedResult.height} px · {processedResult.dpi || dpi} DPI ·{' '}
                    {processedResult.format?.toUpperCase()}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowExportSheet(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={20} color={theme.textMuted} />
                </TouchableOpacity>
              </View>

              {processedResult.targetExceededWarning && (
                <View style={[styles.warnNoticeBox, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="warning-outline" size={16} color="#B45309" />
                  <Text style={styles.warnNoticeText}>{processedResult.targetExceededWarning}</Text>
                </View>
              )}

              <View style={styles.exportBtnRow}>
                <TouchableOpacity
                  onPress={() => handleSaveOrShare(false)}
                  activeOpacity={0.85}
                  style={[styles.exportMainBtn, { backgroundColor: ctaBg }]}
                >
                  <Ionicons name="download-outline" size={17} color={ctaText} />
                  <Text style={[styles.exportMainBtnText, { color: ctaText }]}>Save to device</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleSaveOrShare(true)}
                  activeOpacity={0.85}
                  style={[styles.exportSecondaryBtn, { backgroundColor: theme.surfaceSubtle }]}
                >
                  <Ionicons name="share-social-outline" size={17} color={theme.text} />
                  <Text style={[styles.exportSecondaryBtnText, { color: theme.text }]}>Share</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={() => {
                  setShowExportSheet(false);
                  router.push('/studio/passport');
                }}
                activeOpacity={0.8}
                style={[styles.printSheetShortcut, { backgroundColor: pillActiveBg }]}
              >
                <Ionicons name="print-outline" size={15} color={pillActiveText} />
                <Text style={[styles.printSheetShortcutText, { color: pillActiveText }]}>
                  Create 4, 6 or 8-photo printable sheet
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}

      <ImageFilterBridge ref={bridgeRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerTrashBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 1. Fixed top preview
  fixedPreviewSection: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  canvasStage: {
    height: 196,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  stageTouchSurface: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aspectPreviewBox: {
    borderWidth: 1.2,
    borderRadius: 4,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  emptyFrameTouch: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tapUploadHint: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  biometricGuideOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  biometricOval: {
    width: '62%',
    height: '66%',
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(59, 130, 246, 0.38)',
  },
  biometricCrownLine: {
    position: 'absolute',
    top: '15%',
    width: '50%',
    height: 1,
    backgroundColor: 'rgba(59, 130, 246, 0.28)',
  },
  biometricChinLine: {
    position: 'absolute',
    bottom: '16%',
    width: '50%',
    height: 1,
    backgroundColor: 'rgba(59, 130, 246, 0.28)',
  },
  stageTopRightRow: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rotateCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },
  guideTogglePill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    ...shadows.subtle,
  },
  guideToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  comparePillTrack: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    borderRadius: 999,
    padding: 2,
    gap: 2,
    ...shadows.subtle,
  },
  comparePillBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  comparePillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  pxBadgePill: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    ...shadows.subtle,
  },
  pxBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  stageHintCaption: {
    position: 'absolute',
    bottom: 10,
    right: 12,
    fontSize: 11,
    fontWeight: '500',
  },
  stagePickRow: {
    position: 'absolute',
    bottom: 10,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stagePickLink: {
    fontSize: 12,
    fontWeight: '700',
  },

  // 2. Scrollable settings below preview
  settingsScroll: {
    flex: 1,
  },
  settingsScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 24,
  },
  sectionPrompt: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 8,
  },
  pillsFadeContainer: {
    position: 'relative',
    marginBottom: 14,
  },
  pillsRowContent: {
    gap: 8,
    paddingRight: 32,
  },
  rightFadeWrap: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 28,
    flexDirection: 'row',
  },
  kbPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  choicePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  choicePillText: {
    fontSize: 13,
    fontWeight: '500',
  },

  // Framing toggle
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    marginBottom: 12,
  },
  segmentedItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedItemActive: {
    ...shadows.subtle,
  },
  segmentedText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  backdropInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  backdropInlineLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  backdropDots: {
    flexDirection: 'row',
    gap: 10,
  },
  backdropDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },

  // Advanced accordion
  advancedHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 4,
  },
  advancedHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  advancedHeaderTitle: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  advancedTable: {
    paddingHorizontal: 4,
    paddingTop: 2,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 38,
    paddingVertical: 6,
  },
  kvLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  kvValue: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  inlineEditorPanel: {
    borderRadius: 12,
    padding: 8,
    marginBottom: 6,
    gap: 8,
  },
  dimInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dimInputBox: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '600',
  },
  swapBtn: {
    width: 36,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlinePillsRow: {
    flexDirection: 'row',
    gap: 6,
    padding: 6,
    borderRadius: 12,
    marginBottom: 6,
  },
  inlinePillsGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  inlineMiniPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  inlineMiniPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  rewardRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  rewardRowText: {
    fontSize: 12.5,
    fontWeight: '600',
  },

  // Undo snackbar
  undoSnackbarWrap: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  undoSnackbar: {
    backgroundColor: '#1F2937',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...shadows.card,
  },
  undoSnackbarText: {
    color: '#F9FAFB',
    fontSize: 13,
    fontWeight: '500',
  },
  undoSnackbarAction: {
    color: '#93C5FD',
    fontSize: 13.5,
    fontWeight: '700',
  },

  // 3. Pinned Bottom Footer
  pinnedFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryExportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 14,
    gap: 8,
  },
  primaryExportText: {
    fontSize: 15,
    fontWeight: '700',
  },
  privacyFooterText: {
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 6,
  },

  // Export Ready Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
    padding: 14,
  },
  exportSheetCard: {
    borderRadius: 20,
    padding: 18,
    ...shadows.elevated,
  },
  exportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  checkIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportReadyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  exportReadyMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  warnNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  warnNoticeText: {
    flex: 1,
    fontSize: 11.5,
    color: '#92400E',
    lineHeight: 16,
  },
  exportBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  exportMainBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 12,
    gap: 6,
  },
  exportMainBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  exportSecondaryBtn: {
    flex: 0.7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 12,
    gap: 6,
  },
  exportSecondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  printSheetShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 11,
    gap: 6,
  },
  printSheetShortcutText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
