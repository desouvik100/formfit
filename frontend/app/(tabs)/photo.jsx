import { useLanguage } from '../../src/context/Language';
import { showSaved } from '../../src/services/downloads';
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
import * as Haptics from 'expo-haptics';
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
import { saveExportedFile, shareFile, deleteLocalFile } from '../../src/utils/fileUtils';
import { toPixels, fromPixels, UNITS, DEFAULT_DPI, DPI_OPTIONS } from '../../src/utils/unitConverter';
import {
  showRewardedAd,
  hasRewardedAds,
  hasSessionFeatureUnlock,
  subscribeAdState,
} from '../../src/services/adService';
import Header from '../../src/components/common/Header';
import ImageFilterBridge from '../../src/components/common/ImageFilterBridge';
import { shadows } from '../../src/theme';

const PURPOSE_PRESETS = [
  { id: 'passport', label: 'Passport', sub: '3.5×4.5 cm · 50 KB', w: 3.5, h: 4.5, unit: UNITS.CM, dpi: 300, maxKB: 50, format: 'jpg' },
  { id: 'us_visa', label: 'US visa', sub: '2×2 in · 300 DPI', w: 2.0, h: 2.0, unit: UNITS.INCH, dpi: 300, maxKB: null, format: 'jpg' },
  { id: 'square', label: 'Square', sub: '5×5 cm · 300 DPI', w: 5.0, h: 5.0, unit: UNITS.CM, dpi: 300, maxKB: null, format: 'jpg' },
  { id: 'custom', label: 'Custom', sub: 'Your size', custom: true },
];

const FILE_SIZE_PILLS = [
  { label: '20 KB', value: 20 },
  { label: '50 KB', value: 50 },
  { label: '100 KB', value: 100 },
  { label: 'No limit', value: null },
];

const BG_BACKDROPS = [
  { label: 'White', hex: '#FFFFFF', border: '#CBD5E1', darkCheck: '#0F172A' },
  { label: 'Blue', hex: '#E0F2FE', border: '#7DD3FC', darkCheck: '#0369A1' },
  { label: 'Cream', hex: '#FEF9C3', border: '#FDE047', darkCheck: '#A16207' },
  { label: 'Slate', hex: '#F1F5F9', border: '#94A3B8', darkCheck: '#334155' },
  { label: 'Obsidian', hex: '#0F172A', border: '#475569', darkCheck: '#FFFFFF' },
];

const UNIT_OPTIONS = [
  { id: UNITS.CM, label: 'cm' },
  { id: UNITS.MM, label: 'mm' },
  { id: UNITS.INCH, label: 'inch' },
  { id: UNITS.PX, label: 'px' },
];

const MAX_STUDIO_EDGE = 6000;
const MAX_STUDIO_PIXELS = 12000000;

const clamp01 = (n) => Math.max(0.0, Math.min(1.0, n));
const clampZoom = (z) => Math.max(1.0, Math.min(2.5, Math.round(z * 100) / 100));

const tapHaptic = () => {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)?.catch?.(() => { });
  } catch { }
};

// Session-persisted accordion flag
let sessionAdvancedOpen = false;

export default function PhotoStudioScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const { theme, isDark } = useTheme();
  const { addRecentFile, downloadFile, autoDownload } = useStorage();
  const { isPremium } = usePremium();
  const { getPresetById } = usePresets();
  const params = useLocalSearchParams();

  const bridgeRef = useRef(null);
  const undoTimerRef = useRef(null);
  const lastTapRef = useRef(0);
  const pickerLock = useRef(false);
  const processingLockRef = useRef(false);
  const savingLockRef = useRef(false);
  const getPresetRef = useRef(getPresetById);
  getPresetRef.current = getPresetById;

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
  const [video, setVideo] = useState(hasRewardedAds);
  const [watching, setWatching] = useState(false);
  const [has600DpiSessionPass, setHas600DpiSessionPass] = useState(() =>
    hasSessionFeatureUnlock('dpi_600')
  );

  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [processedResult, setProcessedResult] = useState(null);
  const [previewMode, setPreviewMode] = useState('processed'); // 'processed' | 'original'
  const [showExportSheet, setShowExportSheet] = useState(false);
  const [undoBackup, setUndoBackup] = useState(null);

  useEffect(() => {
    const unsub = subscribeAdState(() => {
      setVideo(hasRewardedAds());
      setHas600DpiSessionPass(hasSessionFeatureUnlock('dpi_600'));
    });
    return () => {
      unsub();
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const invalidateOutput = () => {
    setProcessedResult((prev) => {
      if (prev?.uri) deleteLocalFile(prev.uri).catch(() => { });
      return null;
    });
  };

  useEffect(() => {
    if (params?.presetId) {
      const p = getPresetRef.current(params.presetId);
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
        else setSelectedPurposeId('custom');

        invalidateOutput();
      }
    }
  }, [params?.presetId]);

  const handleToggleAdvanced = () => {
    tapHaptic();
    setShowAdvanced((prev) => {
      const next = !prev;
      sessionAdvancedOpen = next;
      return next;
    });
  };

  const resetUndoBanner = () => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoBackup((prev) => {
      if (prev?.processedResult?.uri) {
        deleteLocalFile(prev.processedResult.uri).catch(() => { });
      }
      return null;
    });
  };

  const applyNewPhoto = (img) => {
    resetUndoBanner();
    invalidateOutput();
    setSelectedImage(img);
    setRotateAngle(0);
    setVerticalFocus(0.22);
    setHorizontalFocus(0.5);
    setZoom(1.0);
    setIsAutoZoom(true);
    setPreviewMode('processed');
  };

  const choosePhoto = async source => {
    if (pickerLock.current || processingLockRef.current || savingLockRef.current) return;
    pickerLock.current = true;
    tapHaptic();
    try {
      const img = await source();
      if (img) applyNewPhoto(img);
    } catch (err) {
      Alert.alert('Could not open photo', err.message);
    } finally {
      pickerLock.current = false;
    }
  };
  const handlePickGallery = () => choosePhoto(pickImageFromGallery);
  const handleCaptureCamera = () => choosePhoto(captureImageWithCamera);

  const handlePromptSource = () => {
    tapHaptic();
    Alert.alert('Choose photo', 'Select a photo from your library or take a new one.', [
      { text: 'Choose from gallery', onPress: handlePickGallery },
      { text: 'Take photo', onPress: handleCaptureCamera },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleClearWithUndo = () => {
    if (!selectedImage) return;
    tapHaptic();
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
      setUndoBackup((prev) => {
        if (prev?.processedResult?.uri) {
          deleteLocalFile(prev.processedResult.uri).catch(() => { });
        }
        return null;
      });
    }, 5500);
  };

  const handleUndoClear = () => {
    if (!undoBackup) return;
    tapHaptic();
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
    tapHaptic();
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
    invalidateOutput();
  };

  const switchToCustomFromAdvanced = () => {
    if (selectedPurposeId !== 'custom') {
      setSelectedPurposeId('custom');
    }
  };

  const handleUnitChange = (nextUnit) => {
    tapHaptic();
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
    invalidateOutput();
  };

  const handleWatchRewardedFor600Dpi = async () => {
    setWatching(true);
    try {
      const res = await showRewardedAd();
      if (res.unavailable) Alert.alert('Video unavailable', 'Please try again later.');
      if (res.rewarded) {
        setHas600DpiSessionPass(true);
        setDpi(600);
        setIsAutoDpi(false);
        switchToCustomFromAdvanced();
        invalidateOutput();
        Alert.alert('600 DPI unlocked', 'Enjoy 600 DPI this session and one hour without ads.');
      }
    } finally {
      setWatching(false);
    }
  };

  const handleSelectDpi = (selectedDpi) => {
    tapHaptic();
    if (selectedDpi !== 600 || isPremium || has600DpiSessionPass) {
      setDpi(selectedDpi);
      setIsAutoDpi(false);
      switchToCustomFromAdvanced();
      invalidateOutput();
      return;
    }

    if (watching) return;
    if (!video) {
      return Alert.alert(
        '600 DPI photo export',
        'Pro includes 600 DPI. You can continue at 300 DPI for free.',
        [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Compare plans', onPress: () => router.push('/premium') },
        ]
      );
    }
    Alert.alert(
      '600 DPI export',
      'Watch a video for 600 DPI this session and one hour without ads.',
      [
        { text: 'Keep 300 DPI', style: 'cancel' },
        { text: 'Watch ad', onPress: handleWatchRewardedFor600Dpi },
      ]
    );
  };

  const handleRotate = () => {
    tapHaptic();
    setRotateAngle((prev) => (prev + 90) % 360);
    invalidateOutput();
  };

  const handleResetFraming = () => {
    tapHaptic();
    setZoom(1.0);
    setHorizontalFocus(0.5);
    setVerticalFocus(0.22);
    setIsAutoZoom(true);
    invalidateOutput();
  };

  // Validate numeric dimensions cleanly for both UI feedback and export guard
  const wNum = parseFloat(widthInput);
  const hNum = parseFloat(heightInput);
  const rawPxW = Number.isFinite(wNum) && wNum > 0 ? toPixels(wNum, selectedUnit, dpi) : 0;
  const rawPxH = Number.isFinite(hNum) && hNum > 0 ? toPixels(hNum, selectedUnit, dpi) : 0;

  let dimensionValidationError = null;
  if (!Number.isFinite(wNum) || wNum <= 0 || !Number.isFinite(hNum) || hNum <= 0) {
    dimensionValidationError = 'Width and height must be positive numbers.';
  } else if (rawPxW < 24 || rawPxH < 24) {
    dimensionValidationError = `Output too small (${rawPxW} × ${rawPxH} px). Minimum is 24 × 24 px.`;
  } else if (rawPxW > MAX_STUDIO_EDGE || rawPxH > MAX_STUDIO_EDGE) {
    dimensionValidationError = `Output (${rawPxW} × ${rawPxH} px) exceeds ${MAX_STUDIO_EDGE} px per side.`;
  } else if (rawPxW * rawPxH > MAX_STUDIO_PIXELS) {
    dimensionValidationError = `Output (${rawPxW} × ${rawPxH} px) exceeds the 12 MP studio memory limit.`;
  }

  const handleProcessImage = async () => {
    if (processingLockRef.current || isProcessing) return;
    if (!selectedImage) {
      handlePromptSource();
      return;
    }

    if (dimensionValidationError) {
      if (!showAdvanced) {
        sessionAdvancedOpen = true;
        setShowAdvanced(true);
      }
      setActiveEditorRow('size');
      Alert.alert('Check dimensions', dimensionValidationError);
      return;
    }

    processingLockRef.current = true;
    tapHaptic();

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

      const requestedPxW = result.width;
      const requestedPxH = result.height;
      let targetExceededWarning = null;
      let dimensionScaledWarning = null;

      if (targetMaxKB && result.sizeBytes > targetMaxKB * 1024) {
        const compressed = await compressImageToTarget({
          sourceUri: result.uri,
          dimensions: { width: result.width, height: result.height },
          targetKB: targetMaxKB,
          format,
          enforceMaxKBOnly: true,
          preserveDimensions: false,
          dpi,
        });

        if (compressed.uri && compressed.uri !== result.uri && result.uri !== selectedImage.uri) {
          deleteLocalFile(result.uri).catch(() => { });
        }

        const outW = compressed.width || result.width;
        const outH = compressed.height || result.height;

        result = {
          ...result,
          uri: compressed.uri,
          width: outW,
          height: outH,
          sizeBytes: compressed.compressedBytes || compressed.sizeBytes || result.sizeBytes,
          sizeFormatted: compressed.compressedFormatted || compressed.sizeFormatted || result.sizeFormatted,
          targetMaxKB,
        };

        if (compressed.achieved === false) {
          targetExceededWarning = `Compressed as close as possible (${result.sizeFormatted} vs ${targetMaxKB} KB limit). Try JPG format or slightly smaller dimensions.`;
        } else if (outW !== requestedPxW || outH !== requestedPxH) {
          dimensionScaledWarning = `Scaled down to ${outW} × ${outH} px so the file fits within ${targetMaxKB} KB.`;
        }
      }

      if (!result?.uri || !(result.sizeBytes > 0)) {
        throw new Error('Could not generate a valid output file. Please try again.');
      }

      const finalResult = {
        ...result,
        requestedWidth: requestedPxW,
        requestedHeight: requestedPxH,
        targetExceededWarning,
        dimensionScaledWarning,
      };
      setProcessedResult((prev) => {
        if (prev?.uri && prev.uri !== finalResult.uri) {
          deleteLocalFile(prev.uri).catch(() => { });
        }
        return finalResult;
      });
      setPreviewMode('processed');
      setShowExportSheet(true);
    } catch (error) {
      Alert.alert('Export failed', error.message || 'Unable to process photo.');
    } finally {
      processingLockRef.current = false;
      setIsProcessing(false);
    }
  };

  const handleSaveOrShare = async (doShare = false) => {
    if (!processedResult || savingLockRef.current || isSaving) return;
    savingLockRef.current = true;
    setIsSaving(true);
    tapHaptic();

    try {
      const purposePrefix =
        selectedPurposeId === 'passport'
          ? 'passport_photo'
          : selectedPurposeId === 'us_visa'
            ? 'us_visa_photo'
            : selectedPurposeId === 'square'
              ? 'square_photo'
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
              : 'Resized photo';

      const entry = await addRecentFile({
        shareOnly: doShare,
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
        showSaved(entry, router, downloadFile);
      }
    } catch (err) {
      Alert.alert('Save failed', err.message);
    } finally {
      savingLockRef.current = false;
      setIsSaving(false);
    }
  };

  // Aspect & cover math
  const lastValidRatioRef = useRef(3.5 / 4.5);
  const computedPxW = rawPxW;
  const computedPxH = rawPxH;
  if (computedPxW > 0 && computedPxH > 0) {
    lastValidRatioRef.current = Math.max(0.4, Math.min(2.4, computedPxW / computedPxH));
  }

  const targetRatio = lastValidRatioRef.current;
  const maxStageW = 204;
  const maxStageH = 152;
  let previewFrameW = maxStageH * targetRatio;
  let previewFrameH = maxStageH;
  if (previewFrameW > maxStageW) {
    previewFrameW = maxStageW;
    previewFrameH = maxStageW / targetRatio;
  }
  previewFrameW = Math.max(74, Math.round(previewFrameW));
  previewFrameH = Math.max(74, Math.round(previewFrameH));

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

  const stagePanResponder = React.useMemo(() => PanResponder.create({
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
          pinched: touches.length > 1,
          dx: 0, dy: 0,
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
          gestureStartRef.current.pinched = true;
          if (!(gestureStartRef.current.pinchDist > 12)) {
            gestureStartRef.current.pinchDist = dist;
            gestureStartRef.current.startZoom = s.zoom;
          } else if (gestureStartRef.current.pinchDist > 12) {
            const nextZ = clampZoom(
              gestureStartRef.current.startZoom * (dist / gestureStartRef.current.pinchDist)
            );
            setZoom(nextZ);
            setIsAutoZoom(false);
            invalidateOutput();
          }
          return;
        }

        const start = gestureStartRef.current;
        if (start.pinchDist !== null) {
          // A remaining finger starts a fresh drag after a pinch.
          Object.assign(start, { pinchDist: null, focusX: s.horizontalFocus,
            focusY: s.verticalFocus, dx: gs.dx, dy: gs.dy });
          return;
        }
        let changed = false;
        if (s.overflowX > 2) {
          setHorizontalFocus(clamp01(start.focusX - (gs.dx - start.dx) / s.overflowX));
          changed = true;
        }
        if (s.overflowY > 2) {
          setVerticalFocus(clamp01(start.focusY - (gs.dy - start.dy) / s.overflowY));
          changed = true;
        }
        if (changed) {
          invalidateOutput();
        }
      },
      onPanResponderRelease: (_, gs) => {
        const wasTap = Math.abs(gs.dx) < 4 && Math.abs(gs.dy) < 4;
        if (wasTap && !gestureStartRef.current.pinched) {
          const now = Date.now();
          if (now - lastTapRef.current < 280) {
            setZoom(1.0);
            setHorizontalFocus(0.5);
            setVerticalFocus(0.22);
            setIsAutoZoom(true);
            invalidateOutput();
          }
          lastTapRef.current = now;
        }
        gestureStartRef.current.pinchDist = null;
      },
      onPanResponderTerminate: () => {
        gestureStartRef.current.pinchDist = null;
      },
    }), []);

  const stageBg = isDark ? theme.surface : '#EEF0F8';
  const stageBorder = isDark ? theme.cardBorder : '#E0E4F2';
  const pillActiveBg = theme.badgeBg;
  const pillActiveText = theme.badgeText;
  const pillIdleBg = theme.surface;
  const pillIdleBorder = theme.cardBorder;
  const cropOutline = theme.primary;
  const has600Access = isPremium || has600DpiSessionPass;

  const unitLabel = UNIT_OPTIONS.find((u) => u.id === selectedUnit)?.label || selectedUnit;
  const faceFocusLabel =
    Math.abs(horizontalFocus - 0.5) > 0.06
      ? 'Custom'
      : verticalFocus < 0.34
        ? 'Auto (face anchor)'
        : 'Center';

  const isFramingModified =
    zoom > 1.02 || Math.abs(horizontalFocus - 0.5) > 0.04 || Math.abs(verticalFocus - 0.22) > 0.04;

  const toggleEditorRow = (rowKey) => {
    tapHaptic();
    setActiveEditorRow((prev) => (prev === rowKey ? null : rowKey));
  };

  const hasWarning = Boolean(
    processedResult?.targetExceededWarning || processedResult?.dimensionScaledWarning
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <Header
        hasConversionInput={!!selectedImage}
        title="Photo studio"
        subtitle="Prepare a photo for upload"
        showBack
        rightAction={
          selectedImage ? (
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={handlePromptSource}
                style={[styles.headerActionBtn, { backgroundColor: theme.surface, borderColor: theme.cardBorder }, shadows.subtle]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Replace photo"
              >
                <Ionicons name="swap-horizontal-outline" size={17} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleClearWithUndo}
                style={[styles.headerActionBtn, { backgroundColor: theme.dangerBg, borderColor: 'transparent' }]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Remove photo"
              >
                <Ionicons name="trash-outline" size={17} color={theme.danger} />
              </TouchableOpacity>
            </View>
          ) : null
        }
      />

      {/* ================================================================= */}
      {/* 1. FIXED PREVIEW STAGE */}
      {/* ================================================================= */}
      <View style={styles.fixedPreviewSection}>
        <View style={[styles.canvasStage, { backgroundColor: stageBg, borderColor: stageBorder }]}>
          <View
            {...(selectedImage && !isShowingProcessed && !isProcessing && !isSaving && fitMode === 'fill' ? stagePanResponder.panHandlers : {})}
            style={styles.stageTouchSurface}
          >
            <View
              style={[
                styles.aspectPreviewBox,
                {
                  width: previewFrameW,
                  height: previewFrameH,
                  borderColor: cropOutline,
                  backgroundColor: !selectedImage
                    ? isDark
                      ? theme.surfaceElevated
                      : '#FFFFFF'
                    : isShowingProcessed || fitMode === 'fit'
                      ? bgColor
                      : '#FFFFFF',
                },
                shadows.card,
              ]}
            >
              {!selectedImage ? (
                <TouchableOpacity
                  onPress={handlePromptSource}
                  activeOpacity={0.82}
                  accessibilityRole="button" accessibilityLabel="Choose a photo"
                  style={styles.emptyFrameTouch}
                >
                  <View style={[styles.emptyAvatarRing, { backgroundColor: theme.badgeBg }]}>
                    <Ionicons name="person-outline" size={24} color={theme.badgeText} />
                  </View>
                  <Text style={[styles.tapUploadHint, { color: theme.text }]}>Add photo</Text>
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

              {selectedImage && showBiometricGuide && !isShowingProcessed && (
                <View style={styles.biometricGuideOverlay} pointerEvents="none">
                  <View style={styles.biometricOval} />
                  <View style={styles.biometricCrownLine} />
                  <View style={styles.biometricChinLine} />
                </View>
              )}
            </View>
          </View>

          {/* Top-Left: Compare Original/Output OR Stage Spec Pill */}
          {processedResult ? (
            <View
              style={[
                styles.comparePillTrack,
                { backgroundColor: isDark ? theme.surfaceElevated : 'rgba(255,255,255,0.94)' },
              ]}
            >
              <TouchableOpacity
                onPress={() => { tapHaptic(); setPreviewMode('original'); }}
                style={[styles.comparePillBtn, previewMode === 'original' && { backgroundColor: theme.primary }]}
              >
                <Text
                  style={[
                    styles.comparePillText,
                    { color: previewMode === 'original' ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  Original
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => { tapHaptic(); setPreviewMode('processed'); }}
                style={[styles.comparePillBtn, previewMode === 'processed' && { backgroundColor: theme.primary }]}
              >
                <Text
                  style={[
                    styles.comparePillText,
                    { color: previewMode === 'processed' ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  Output
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.stageSpecPill, { backgroundColor: isDark ? theme.surfaceElevated : 'rgba(255,255,255,0.92)' }]}>
              <Text style={[styles.stageSpecText, { color: theme.textSecondary }]}>
                {widthInput || '0'}×{heightInput || '0'} {unitLabel}
              </Text>
            </View>
          )}

          {/* Top-Right Controls: Rotate + Guide on/off */}
          {selectedImage && !isShowingProcessed && <View style={styles.stageTopRightRow}>
            <TouchableOpacity
              onPress={handleRotate}
              disabled={isProcessing || isSaving}
              activeOpacity={0.8}
              accessibilityLabel="Rotate photo"
              style={[
                styles.rotateCircleBtn,
                { backgroundColor: isDark ? theme.surfaceElevated : '#FFFFFF' },
                !selectedImage && { opacity: 0.45 },
              ]}
            >
              <Ionicons name="refresh-outline" size={16} color={theme.text} />
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="switch" accessibilityLabel="Photo alignment guide"
              accessibilityState={{ checked: showBiometricGuide }}
              onPress={() => { tapHaptic(); setShowBiometricGuide((prev) => !prev); }}
              activeOpacity={0.8}
              style={[
                styles.guideTogglePill,
                {
                  backgroundColor: showBiometricGuide
                    ? theme.primary
                    : isDark
                      ? theme.surfaceElevated
                      : '#FFFFFF',
                },
              ]}
            >
              <Ionicons
                name={showBiometricGuide ? 'scan-outline' : 'eye-off-outline'}
                size={13}
                color={showBiometricGuide ? '#FFFFFF' : theme.textSecondary}
              />
              <Text
                style={[
                  styles.guideToggleText,
                  { color: showBiometricGuide ? '#FFFFFF' : theme.textSecondary },
                ]}
              >
                Guide
              </Text>
            </TouchableOpacity>
          </View>}

          {/* Bottom-Left Dimensions + Output File Size Badge */}
          <TouchableOpacity
            disabled={!processedResult}
            onPress={() => processedResult && setShowExportSheet(true)}
            activeOpacity={0.85}
            style={[
              styles.pxBadgePill,
              {
                backgroundColor: isShowingProcessed
                  ? hasWarning
                    ? theme.warningBg
                    : theme.successBg
                  : isDark
                    ? theme.surfaceElevated
                    : '#FFFFFF',
              },
            ]}
          >
            <Text
              style={[
                styles.pxBadgeText,
                {
                  color: isShowingProcessed
                    ? hasWarning
                      ? theme.warning
                      : theme.success
                    : theme.text,
                },
              ]}
            >
              {isShowingProcessed
                ? `${processedResult.width}×${processedResult.height} px · ${processedResult.sizeFormatted}`
                : computedPxW > 0 && computedPxH > 0
                  ? `${computedPxW} × ${computedPxH} px`
                  : 'Invalid size'}
            </Text>
          </TouchableOpacity>

          {/* Zoom and framing */}
          {selectedImage ? (
            !isShowingProcessed && fitMode === 'fill' ? (
              <View style={[styles.zoomCapsule, { backgroundColor: isDark ? theme.surfaceElevated : '#FFFFFF' }]}>
                <TouchableOpacity
                  onPress={() => {
                    tapHaptic();
                    setZoom((prev) => clampZoom(prev - 0.2));
                    setIsAutoZoom(false);
                    invalidateOutput();
                  }}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 4 }}
                  accessibilityLabel="Zoom out"
                >
                  <Ionicons name="remove" size={14} color={theme.text} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleResetFraming}
                  disabled={!isFramingModified}
                  hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                  accessibilityLabel="Reset crop framing"
                >
                  <Text style={[styles.zoomCapsuleText, { color: isFramingModified ? theme.primary : theme.textSecondary }]}>
                    {zoom.toFixed(1)}×
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    tapHaptic();
                    setZoom((prev) => clampZoom(prev + 0.2));
                    setIsAutoZoom(false);
                    invalidateOutput();
                  }}
                  hitSlop={{ top: 6, bottom: 6, left: 4, right: 6 }}
                  accessibilityLabel="Zoom in"
                >
                  <Ionicons name="add" size={14} color={theme.text} />
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={[styles.stageHintCaption, { color: theme.textSecondary }]} pointerEvents="none">
                {isShowingProcessed ? 'Tap size badge to save' : 'Full photo padded'}
              </Text>
            )
          ) : null}
        </View>

        {/* Inline Export Ready Status Strip */}
        {processedResult && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setShowExportSheet(true)}
            style={[
              styles.readyBanner,
              {
                backgroundColor: hasWarning ? theme.warningBg : theme.successBg,
                borderColor: hasWarning ? theme.warning : theme.success,
              },
            ]}
          >
            <Ionicons
              name={hasWarning ? 'alert-circle' : 'checkmark-circle'}
              size={18}
              color={hasWarning ? theme.warning : theme.success}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.readyBannerTitle, { color: theme.text }]}>
                Ready · {processedResult.sizeFormatted} ({processedResult.width}×{processedResult.height} px · {processedResult.dpi || dpi} DPI)
              </Text>
              <Text style={[styles.readyBannerSub, { color: theme.textSecondary }]} numberOfLines={1}>
                {processedResult.targetExceededWarning ||
                  processedResult.dimensionScaledWarning ||
                  'Tap here to save to device or share'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* ================================================================= */}
      {/* 2. SCROLLABLE STUDIO SETTINGS */}
      {/* ================================================================= */}
      <ScrollView
        style={styles.settingsScroll}
        contentContainerStyle={styles.settingsScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 1. Purpose & dimensions */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionPrompt, { color: theme.text }]}>Photo size</Text>
          <TouchableOpacity
            onPress={() => {
              tapHaptic();
              router.push('/studio/presets');
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.sectionActionLink, { color: theme.primary }]}>Exam presets →</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.purposeScroll}
        >
          {PURPOSE_PRESETS.map((preset) => {
            const active = selectedPurposeId === preset.id;
            return (
              <TouchableOpacity
                key={preset.id}
                onPress={() => handleApplyPurpose(preset)}
                activeOpacity={0.82}
                style={[
                  styles.purposeCard,
                  {
                    backgroundColor: active ? theme.primary : pillIdleBg,
                    borderColor: active ? theme.primary : pillIdleBorder,
                  },
                ]}
              >
                <Text style={[styles.purposeLabel, { color: active ? '#FFFFFF' : theme.text }]}>
                  {preset.label}
                </Text>
                <Text style={[styles.purposeSub, { color: active ? '#E0E7FF' : theme.textSecondary }]}>
                  {preset.sub}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* 2. Max file size */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionPrompt, { color: theme.text }]}>Maximum file size</Text>

        </View>

        <View style={styles.kbPillsWrap}>
          {FILE_SIZE_PILLS.map((opt) => {
            const active = targetMaxKB === opt.value;
            return (
              <TouchableOpacity
                key={opt.label}
                onPress={() => {
                  tapHaptic();
                  setTargetMaxKB(opt.value);
                  invalidateOutput();
                }}
                activeOpacity={0.8}
                style={[
                  styles.choicePill,
                  {
                    backgroundColor: active ? pillActiveBg : pillIdleBg,
                    borderColor: active ? theme.primary : pillIdleBorder,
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

        {format === 'png' && targetMaxKB !== null && targetMaxKB <= 50 && (
          <View style={[styles.tipNotice, { backgroundColor: theme.warningBg }]}>
            <Ionicons name="bulb-outline" size={15} color={theme.warning} />
            <Text style={[styles.tipNoticeText, { color: theme.textSecondary }]}>
              PNG files are larger than JPG. Switch to JPG under Advanced if you need under {targetMaxKB} KB at full resolution.
            </Text>
          </View>
        )}

        {/* 3. Framing & backdrop */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionPrompt, { color: theme.text }]}>Framing</Text>
          <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
            {selectedImage && !isShowingProcessed ? (fitMode === 'fill' ? 'Drag or pinch to adjust' : 'Adds a border') : null}
          </Text>
        </View>

        <View style={[styles.segmentedTrack, { backgroundColor: isDark ? theme.surface : '#EAECEF', borderColor: theme.cardBorder }]}>
          <TouchableOpacity
            accessibilityRole="radio" accessibilityState={{ checked: fitMode === 'fill' }}
            disabled={isProcessing || isSaving}
            onPress={() => {
              if (fitMode === 'fill') return;
              tapHaptic();
              setFitMode('fill');
              invalidateOutput();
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
            <Ionicons
              name="crop-outline"
              size={15}
              color={fitMode === 'fill' ? theme.primary : theme.textSecondary}
            />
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
            accessibilityRole="radio" accessibilityState={{ checked: fitMode === 'fit' }}
            disabled={isProcessing || isSaving}
            onPress={() => {
              if (fitMode === 'fit') return;
              tapHaptic();
              setFitMode('fit');
              invalidateOutput();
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
            <Ionicons
              name="expand-outline"
              size={15}
              color={fitMode === 'fit' ? theme.primary : theme.textSecondary}
            />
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
          <View style={[styles.backdropInlineRow, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <Text style={[styles.backdropInlineLabel, { color: theme.textSecondary }]}>Margin fill</Text>
            <View style={styles.backdropDots}>
              {BG_BACKDROPS.map((bd) => {
                const selected = bgColor === bd.hex;
                return (
                  <TouchableOpacity
                    key={bd.hex}
                    accessibilityLabel={`${bd.label} background`}
                    onPress={() => {
                      tapHaptic();
                      setBgColor(bd.hex);
                      invalidateOutput();
                    }}
                    style={[
                      styles.backdropDot,
                      {
                        backgroundColor: bd.hex,
                        borderColor: selected ? theme.primary : bd.border,
                        borderWidth: selected ? 2.5 : 1,
                      },
                    ]}
                  >
                    {selected && <Ionicons name="checkmark" size={13} color={bd.darkCheck} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* 4. Advanced Accordion */}
        <TouchableOpacity
          onPress={handleToggleAdvanced}
          activeOpacity={0.82}
          style={[
            styles.advancedHeaderCard,
            { backgroundColor: pillIdleBg, borderColor: dimensionValidationError ? theme.danger : pillIdleBorder },
          ]}
        >
          <View style={styles.advancedHeaderLeft}>
            <View style={[styles.advancedIconBox, { backgroundColor: theme.badgeBg }]}>
              <Ionicons name="options-outline" size={16} color={theme.badgeText} />
            </View>
            <View>
              <Text style={[styles.advancedHeaderTitle, { color: theme.text }]}>Fine-tune dimensions & DPI</Text>
              <Text style={[styles.advancedSummaryLine, { color: dimensionValidationError ? theme.danger : theme.textSecondary }]}>
                {dimensionValidationError
                  ? 'Invalid dimensions'
                  : `${widthInput || '0'}×${heightInput || '0'} ${unitLabel} · ${dpi} DPI · ${format.toUpperCase()}`}
              </Text>
            </View>
          </View>
          <Ionicons
            name={showAdvanced ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.textSecondary}
          />
        </TouchableOpacity>

        {showAdvanced && (
          <View style={[styles.advancedTable, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            {/* Size */}
            <TouchableOpacity
              onPress={() => toggleEditorRow('size')}
              activeOpacity={0.7}
              style={styles.kvRow}
            >
              <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Size</Text>
              <Text style={[styles.kvValue, { color: dimensionValidationError ? theme.danger : theme.text }]}>
                {widthInput || '0'} × {heightInput || '0'} {unitLabel}
                {isAutoSize && selectedPurposeId !== 'custom' ? ' (auto)' : ''}
              </Text>
            </TouchableOpacity>

            {activeEditorRow === 'size' && (
              <View style={[styles.inlineEditorPanel, { backgroundColor: theme.surfaceSubtle }]}>
                <View style={styles.dimInputsRow}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={[styles.dimFieldLabel, { color: theme.textSecondary }]}>Width ({unitLabel})</Text>
                    <TextInput
                      value={widthInput}
                      onChangeText={(val) => {
                        setWidthInput(val);
                        setIsAutoSize(false);
                        switchToCustomFromAdvanced();
                        invalidateOutput();
                      }}
                      keyboardType="numeric"
                      placeholder="Width"
                      placeholderTextColor={theme.textMuted}
                      style={[styles.dimInputBox, { backgroundColor: pillIdleBg, color: theme.text }]}
                    />
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      tapHaptic();
                      const prevW = widthInput;
                      setWidthInput(heightInput);
                      setHeightInput(prevW);
                      setIsAutoSize(false);
                      switchToCustomFromAdvanced();
                      invalidateOutput();
                    }}
                    style={[styles.swapBtn, { backgroundColor: pillIdleBg, marginTop: 18 }]}
                    accessibilityLabel="Swap width and height"
                  >
                    <Ionicons name="swap-horizontal" size={16} color={pillActiveText} />
                  </TouchableOpacity>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={[styles.dimFieldLabel, { color: theme.textSecondary }]}>Height ({unitLabel})</Text>
                    <TextInput
                      value={heightInput}
                      onChangeText={(val) => {
                        setHeightInput(val);
                        setIsAutoSize(false);
                        switchToCustomFromAdvanced();
                        invalidateOutput();
                      }}
                      keyboardType="numeric"
                      placeholder="Height"
                      placeholderTextColor={theme.textMuted}
                      style={[styles.dimInputBox, { backgroundColor: pillIdleBg, color: theme.text }]}
                    />
                  </View>
                </View>
                {dimensionValidationError ? (
                  <Text style={[styles.dimValidationText, { color: theme.danger }]}>{dimensionValidationError}</Text>
                ) : (
                  <Text style={[styles.dimValidationText, { color: theme.textSecondary }]}>
                    Renders at {computedPxW} × {computedPxH} px ({dpi} DPI)
                  </Text>
                )}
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
                    const locked600 = d === 600 && !has600Access;
                    return (
                      <TouchableOpacity
                        key={d}
                        onPress={() => handleSelectDpi(d)}
                        style={[
                          styles.inlineMiniPill,
                          { backgroundColor: active ? pillActiveBg : pillIdleBg },
                        ]}
                      >
                        <View style={styles.dpiPillInner}>
                          <Text
                            style={[
                              styles.inlineMiniPillText,
                              { color: active ? pillActiveText : theme.text },
                            ]}
                          >
                            {d}
                          </Text>
                          {locked600 && (
                            <Ionicons name="lock-closed" size={11} color={theme.textMuted} />
                          )}
                        </View>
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
                        tapHaptic();
                        setFormat(fmt);
                        setIsAutoFormat(false);
                        switchToCustomFromAdvanced();
                        invalidateOutput();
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
                    tapHaptic();
                    setVerticalFocus(0.22);
                    setHorizontalFocus(0.5);
                    switchToCustomFromAdvanced();
                    invalidateOutput();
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
                    Auto (face)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    tapHaptic();
                    setVerticalFocus(0.5);
                    setHorizontalFocus(0.5);
                    switchToCustomFromAdvanced();
                    invalidateOutput();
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
                {zoom.toFixed(1)}×{isAutoZoom && selectedPurposeId !== 'custom' ? ' (auto)' : ''}
              </Text>
            </TouchableOpacity>

            {activeEditorRow === 'zoom' && (
              <View style={[styles.inlinePillsRow, { backgroundColor: theme.surfaceSubtle }]}>
                <TouchableOpacity
                  onPress={() => {
                    tapHaptic();
                    setZoom((prev) => clampZoom(prev - 0.2));
                    setIsAutoZoom(false);
                    switchToCustomFromAdvanced();
                    invalidateOutput();
                  }}
                  style={[styles.inlineMiniPill, { backgroundColor: pillIdleBg }]}
                >
                  <Text style={[styles.inlineMiniPillText, { color: theme.text }]}>−</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    tapHaptic();
                    setZoom(1.0);
                    setIsAutoZoom(true);
                    switchToCustomFromAdvanced();
                    invalidateOutput();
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
                    Reset (1.0×)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    tapHaptic();
                    setZoom((prev) => clampZoom(prev + 0.2));
                    setIsAutoZoom(false);
                    switchToCustomFromAdvanced();
                    invalidateOutput();
                  }}
                  style={[styles.inlineMiniPill, { backgroundColor: pillIdleBg }]}
                >
                  <Text style={[styles.inlineMiniPillText, { color: theme.text }]}>+</Text>
                </TouchableOpacity>
              </View>
            )}

            {!isPremium && has600DpiSessionPass && (
              <View style={[styles.rewardRowBtn, { backgroundColor: theme.successBg, marginTop: 6 }]}>
                <Ionicons name="checkmark-circle" size={16} color={theme.success} />
                <Text style={[styles.rewardRowText, { color: theme.success }]}>
                  600 DPI unlocked for this session
                </Text>
              </View>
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
        {processedResult ? (
          <View style={styles.footerSplitRow}>
            <TouchableOpacity
              onPress={() => setShowExportSheet(true)}
              activeOpacity={0.86}
              style={[styles.primaryExportBtn, { flex: 1, backgroundColor: theme.primary }]}
            >
              <Ionicons name="download-outline" size={18} color="#FFFFFF" />
              <Text style={[styles.primaryExportText, { color: '#FFFFFF' }]}>
                Save or share ({processedResult.sizeFormatted})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleProcessImage}
              disabled={isProcessing}
              activeOpacity={0.82}
              style={[styles.reExportBtn, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}
              accessibilityLabel="Re-export photo"
            >
              {isProcessing ? (
                <ActivityIndicator size="small" color={theme.text} />
              ) : (
                <Ionicons name="refresh-outline" size={19} color={theme.text} />
              )}
            </TouchableOpacity>
          </View>
        ) : !selectedImage ? (
            <View style={styles.stagePickRow}>
              <TouchableOpacity
                onPress={handlePickGallery}
                style={[styles.stagePickPill, { backgroundColor: theme.primary, flex: 1.45 }]}
                accessibilityRole="button"
              >
                <Ionicons name="images-outline" size={19} color="#FFFFFF" />
                <Text style={[styles.stagePickLink, { color: '#FFFFFF' }]}>{t('gallery')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleCaptureCamera}
                style={[styles.stagePickPill, { backgroundColor: theme.badgeBg }]}
                accessibilityRole="button"
              >
                <Ionicons name="camera-outline" size={19} color={theme.badgeText} />
                <Text style={[styles.stagePickLink, { color: theme.badgeText }]}>{t('camera')}</Text>
              </TouchableOpacity>
            </View>
        ) : (
          <TouchableOpacity
            onPress={handleProcessImage}
            disabled={isProcessing}
            activeOpacity={0.86}
            style={[styles.primaryExportBtn, { backgroundColor: theme.primary }]}
          >
            {isProcessing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name={'download-outline'} size={18} color="#FFFFFF" />
            )}
            <Text style={[styles.primaryExportText, { color: '#FFFFFF' }]}>
              {isProcessing
                ? 'Exporting photo…'
                : 'Export photo'}
            </Text>
          </TouchableOpacity>
        )}
        <Text style={[styles.privacyFooterText, { color: theme.textSecondary }]}>
          {selectedImage && !dimensionValidationError
            ? `${computedPxW} × ${computedPxH} px · ${dpi} DPI · ${targetMaxKB ? `≤ ${targetMaxKB} KB` : 'Best quality'} · Processed on device`
            : 'Processed privately on your device'}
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
          onRequestClose={() => !isSaving && setShowExportSheet(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.exportSheetCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
              <View style={styles.exportHeader}>
                <Image source={{ uri: processedResult.uri }} style={styles.exportThumb} resizeMode="cover" />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={styles.exportTitleRow}>
                    <Ionicons
                      name={hasWarning ? 'alert-circle' : 'checkmark-circle'}
                      size={17}
                      color={hasWarning ? theme.warning : theme.success}
                    />
                    <Text style={[styles.exportReadyTitle, { color: theme.text }]}>
                      Final size: {processedResult.sizeFormatted}
                    </Text>
                  </View>
                  <Text style={[styles.exportReadyMeta, { color: theme.textSecondary }]}>
                    {processedResult.width} × {processedResult.height} px · {processedResult.dpi || dpi} DPI ·{' '}
                    {processedResult.format?.toUpperCase()}
                  </Text>
                </View>
                <TouchableOpacity
                  disabled={isSaving}
                  onPress={() => setShowExportSheet(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={20} color={theme.textMuted} />
                </TouchableOpacity>
              </View>

              {/* Output Verification Grid */}
              <View style={[styles.specGrid, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
                <View style={styles.specCell}>
                  <Text style={[styles.specCellLabel, { color: theme.textMuted }]}>PIXELS</Text>
                  <Text style={[styles.specCellVal, { color: theme.text }]}>
                    {processedResult.width}×{processedResult.height}
                  </Text>
                </View>
                <View style={styles.specCell}>
                  <Text style={[styles.specCellLabel, { color: theme.textMuted }]}>DENSITY</Text>
                  <Text style={[styles.specCellVal, { color: theme.text }]}>{processedResult.dpi || dpi} DPI</Text>
                </View>
                <View style={styles.specCell}>
                  <Text style={[styles.specCellLabel, { color: theme.textMuted }]}>LIMIT</Text>
                  <Text
                    style={[
                      styles.specCellVal,
                      {
                        color: processedResult.targetExceededWarning
                          ? theme.warning
                          : theme.success,
                      },
                    ]}
                  >
                    {targetMaxKB ? `${targetMaxKB} KB` : 'None'}
                  </Text>
                </View>
              </View>

              {(processedResult.targetExceededWarning || processedResult.dimensionScaledWarning) && (
                <View style={[styles.warnNoticeBox, { backgroundColor: theme.warningBg }]}>
                  <Ionicons name="warning-outline" size={16} color={theme.warning} />
                  <Text style={[styles.warnNoticeText, { color: isDark ? '#FDE68A' : '#92400E' }]}>
                    {processedResult.targetExceededWarning || processedResult.dimensionScaledWarning}
                  </Text>
                </View>
              )}

              <View style={styles.exportBtnRow}>
                <TouchableOpacity
                  disabled={isSaving}
                  onPress={() => handleSaveOrShare(false)}
                  activeOpacity={0.85}
                  style={[styles.exportMainBtn, { backgroundColor: theme.primary, opacity: isSaving ? 0.7 : 1 }]}
                >
                  {isSaving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="download-outline" size={17} color="#FFFFFF" />
                  )}
                  <Text style={[styles.exportMainBtnText, { color: '#FFFFFF' }]}>
                    {isSaving ? 'Saving…' : autoDownload ? 'Download' : 'Save in DocSahayak'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isSaving}
                  onPress={() => handleSaveOrShare(true)}
                  activeOpacity={0.85}
                  style={[styles.exportSecondaryBtn, { backgroundColor: theme.surfaceSubtle, opacity: isSaving ? 0.7 : 1 }]}
                >
                  <Ionicons name="share-social-outline" size={17} color={theme.text} />
                  <Text style={[styles.exportSecondaryBtnText, { color: theme.text }]}>Share</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                disabled={isSaving}
                onPress={() => {
                  tapHaptic();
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 1. Fixed top preview
  fixedPreviewSection: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 8,
  },
  canvasStage: {
    height: 204,
    borderRadius: 15,
    borderWidth: 1,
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
    borderWidth: 1.5,
    borderRadius: 6,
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
    gap: 6,
  },
  emptyAvatarRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tapUploadHint: {
    fontSize: 11.5,
    fontWeight: '700',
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
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(99, 102, 241, 0.5)',
  },
  biometricCrownLine: {
    position: 'absolute',
    top: '15%',
    width: '50%',
    height: 1,
    backgroundColor: 'rgba(99, 102, 241, 0.36)',
  },
  biometricChinLine: {
    position: 'absolute',
    bottom: '16%',
    width: '50%',
    height: 1,
    backgroundColor: 'rgba(99, 102, 241, 0.36)',
  },
  stageTopRightRow: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  rotateCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },
  guideTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 16,
    ...shadows.subtle,
  },
  guideToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stageSpecPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    ...shadows.subtle,
  },
  stageSpecText: {
    fontSize: 11,
    fontWeight: '700',
  },
  comparePillTrack: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    gap: 2,
    ...shadows.subtle,
  },
  comparePillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  comparePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pxBadgePill: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    ...shadows.subtle,
  },
  pxBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  zoomCapsule: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 999,
    ...shadows.subtle,
  },
  zoomCapsuleText: {
    fontSize: 11.5,
    fontWeight: '800',
    minWidth: 28,
    textAlign: 'center',
  },
  stageHintCaption: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    fontSize: 11,
    fontWeight: '600',
  },
  stagePickRow: { flexDirection: 'row', gap: 10 },
  stagePickPill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 12, minHeight: 50, borderRadius: 13,
  },
  stagePickLink: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  readyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  readyBannerTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  readyBannerSub: {
    fontSize: 11.5,
    marginTop: 1,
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
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionPrompt: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  sectionHint: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  sectionActionLink: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  purposeScroll: {
    gap: 8,
    paddingBottom: 14,
    paddingRight: 8,
  },
  purposeCard: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    minWidth: 108,
  },
  purposeLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  purposeSub: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  kbPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  choicePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  choicePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  tipNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    marginBottom: 12,
  },
  tipNoticeText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },

  // Framing toggle
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 3,
    marginBottom: 10,
  },
  segmentedItem: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedItemActive: {
    ...shadows.subtle,
  },
  segmentedText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  backdropInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  backdropInlineLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  backdropDots: {
    flexDirection: 'row',
    gap: 10,
  },
  backdropDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Advanced accordion
  advancedHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginTop: 2,
    marginBottom: 6,
  },
  advancedHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  advancedIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advancedHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  advancedSummaryLine: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1,
  },
  advancedTable: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 6,
    marginBottom: 8,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
    paddingVertical: 6,
  },
  kvLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  kvValue: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  inlineEditorPanel: {
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    gap: 8,
  },
  dimInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dimFieldLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  dimInputBox: {
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '700',
  },
  dimValidationText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  swapBtn: {
    width: 36,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlinePillsRow: {
    flexDirection: 'row',
    gap: 6,
    padding: 6,
    borderRadius: 12,
    marginBottom: 8,
  },
  inlinePillsGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  inlineMiniPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineMiniPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  dpiPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rewardRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    marginBottom: 4,
  },
  rewardRowText: {
    fontSize: 12.5,
    fontWeight: '700',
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
    color: '#A5B4FC',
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
  footerSplitRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  primaryExportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 15,
    gap: 8,
  },
  reExportBtn: {
    width: 50,
    height: 50,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryExportText: {
    fontSize: 15,
    fontWeight: '800',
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
    backgroundColor: 'rgba(0,0,0,0.52)',
    justifyContent: 'flex-end',
    padding: 14,
  },
  exportSheetCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    ...shadows.elevated,
  },
  exportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  exportThumb: {
    width: 48,
    height: 56,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  exportTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exportReadyTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  exportReadyMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  specGrid: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    marginBottom: 12,
  },
  specCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  specCellLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  specCellVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  warnNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    marginBottom: 12,
  },
  warnNoticeText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  exportBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  exportMainBtn: {
    flex: 1.35,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: 13,
    gap: 6,
  },
  exportMainBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  exportSecondaryBtn: {
    flex: 0.65,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: 13,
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
    paddingVertical: 11,
    borderRadius: 12,
    gap: 6,
  },
  printSheetShortcutText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
