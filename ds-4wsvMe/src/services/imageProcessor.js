/**
 * DocSahayak Photo Studio Engine
 * Crop (aspect-preserving + portrait anchor + zoom), rotate, precision resize (cm, mm, in, px),
 * solid backdrop compositing, and DPI processing.
 */

import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { toPixels, formatFileSize } from '../utils/unitConverter';
import { deleteLocalFile, readFileAsBase64, writeBase64TempFile } from '../utils/fileUtils';
import { embedImageDpiOnFile } from '../utils/imageMetadata';

const normalizePickedImage = async (asset) => {
  try {
    const normalized = await ImageManipulator.manipulateAsync(asset.uri, [], {
      compress: 0.98,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    const fileInfo = await FileSystem.getInfoAsync(normalized.uri);
    const sizeBytes = fileInfo.size || asset.fileSize || 0;
    return {
      uri: normalized.uri,
      width: normalized.width || asset.width,
      height: normalized.height || asset.height,
      fileName: asset.fileName || undefined,
      sizeBytes,
      sizeFormatted: formatFileSize(sizeBytes),
    };
  } catch {
    const fileInfo = await FileSystem.getInfoAsync(asset.uri);
    const sizeBytes = fileInfo.size || asset.fileSize || 0;
    return {
      uri: asset.uri,
      width: asset.width,
      height: asset.height,
      fileName: asset.fileName || undefined,
      sizeBytes,
      sizeFormatted: formatFileSize(sizeBytes),
    };
  }
};

/**
 * Launch device gallery picker
 */
export const pickImageFromGallery = async () => {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Gallery permission is required to select photos.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return normalizePickedImage(result.assets[0]);
};

/**
 * Launch camera capture
 */
export const captureImageWithCamera = async () => {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Camera permission is required to capture photos.');
  }

  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: false,
    quality: 1,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return normalizePickedImage(result.assets[0]);
};

/**
 * Compute non-distorting cover crop rect for target aspect ratio & portrait zoom/anchor
 * horizontalFocus: 0.0 (left) .. 0.5 (center) .. 1.0 (right)
 * verticalFocus: 0.0 (top) .. 0.5 (center) .. 1.0 (bottom)
 */
const computeCoverCrop = (
  srcW,
  srcH,
  destW,
  destH,
  { zoom = 1.0, verticalFocus = 0.22, horizontalFocus = 0.5 } = {}
) => {
  if (!srcW || !srcH || !destW || !destH) return null;

  const srcRatio = srcW / srcH;
  const destRatio = destW / destH;
  const safeZoom = Math.max(1.0, Math.min(3.0, zoom || 1.0));
  const anchorX = Math.max(0.0, Math.min(1.0, horizontalFocus ?? 0.5));
  const anchorY = Math.max(0.0, Math.min(1.0, verticalFocus ?? 0.22));

  let cropW;
  let cropH;

  if (srcRatio > destRatio) {
    // Source is wider than target -> crop width
    cropH = srcH / safeZoom;
    cropW = cropH * destRatio;
  } else {
    // Source is taller (or matching) -> crop height
    cropW = srcW / safeZoom;
    cropH = cropW / destRatio;
  }

  cropW = Math.max(1, Math.min(srcW, Math.round(cropW)));
  cropH = Math.max(1, Math.min(srcH, Math.round(cropH)));

  const originX = Math.max(0, Math.min(srcW - cropW, Math.round((srcW - cropW) * anchorX)));
  const originY = Math.max(0, Math.min(srcH - cropH, Math.round((srcH - cropH) * anchorY)));

  return {
    originX,
    originY,
    width: cropW,
    height: cropH,
  };
};

/**
 * Apply transformations (rotate, aspect-preserving crop or fit-with-backdrop, resize) to image
 */
export const processImage = async ({
  sourceUri,
  crop = null, // explicit { originX, originY, width, height }
  rotateDegrees = 0, // 0, 90, 180, 270
  targetWidth, // target dimension in target unit
  targetHeight,
  unit = 'px',
  dpi = 300,
  format = 'jpg', // 'jpg' | 'png'
  quality = 0.92,
  fitMode = 'fill', // 'fill' (no distortion cover crop) | 'fit' (pad inside backdropColor)
  backgroundColor = '#FFFFFF',
  zoom = 1.0,
  verticalFocus = 0.22, // bias slightly higher for portraits so crown isn't cropped
  horizontalFocus = 0.5, // horizontal pan anchor (0 left .. 1 right)
  canvasBridge = null, // optional ImageFilterBridge ref for real 'fit' solid-color padding
}) => {
  if (!sourceUri) {
    throw new Error('No image source URI provided.');
  }

  const normalizedFormat = format.toLowerCase() === 'png' ? 'png' : 'jpg';
  const exportFormat =
    normalizedFormat === 'png'
      ? ImageManipulator.SaveFormat.PNG
      : ImageManipulator.SaveFormat.JPEG;

  let workingUri = sourceUri;
  let createdTempUri = null;

  // Step 1: Rotate first so source dimensions reflect final orientation before aspect crop
  if (rotateDegrees && rotateDegrees % 360 !== 0) {
    const rotated = await ImageManipulator.manipulateAsync(
      workingUri,
      [{ rotate: rotateDegrees }],
      { compress: 1.0, format: ImageManipulator.SaveFormat.JPEG }
    );
    workingUri = rotated.uri;
    createdTempUri = rotated.uri;
  }

  const destPxWidth = targetWidth ? toPixels(targetWidth, unit, dpi) : 0;
  const destPxHeight = targetHeight ? toPixels(targetHeight, unit, dpi) : 0;

  // Step 2: Fit mode with genuine baked backdrop padding via Canvas Bridge (if available)
  if (
    fitMode === 'fit' &&
    destPxWidth > 0 &&
    destPxHeight > 0 &&
    canvasBridge &&
    typeof canvasBridge.padWithBackground === 'function'
  ) {
    try {
      let fitSourceUri = workingUri;
      let fitTempUri = null;
      const probe = await ImageManipulator.manipulateAsync(workingUri, [], {
        compress: 1.0,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      fitTempUri = probe.uri;

      const scale = Math.min(destPxWidth / probe.width, destPxHeight / probe.height);
      const fitW = Math.max(1, Math.round(probe.width * scale));
      const fitH = Math.max(1, Math.round(probe.height * scale));
      if (fitW < probe.width || fitH < probe.height) {
        const downscaled = await ImageManipulator.manipulateAsync(
          probe.uri,
          [{ resize: { width: fitW, height: fitH } }],
          { compress: 0.98, format: ImageManipulator.SaveFormat.JPEG }
        );
        if (probe.uri !== workingUri && probe.uri !== sourceUri) {
          deleteLocalFile(probe.uri).catch(() => {});
        }
        fitSourceUri = downscaled.uri;
        fitTempUri = downscaled.uri;
      } else {
        fitSourceUri = probe.uri;
      }

      const base64 = await readFileAsBase64(fitSourceUri);
      if (fitTempUri && fitTempUri !== workingUri && fitTempUri !== sourceUri) {
        deleteLocalFile(fitTempUri).catch(() => {});
      }

      const padded = await canvasBridge.padWithBackground({
        base64,
        mimeType: 'image/jpeg',
        targetWidth: destPxWidth,
        targetHeight: destPxHeight,
        backgroundColor: backgroundColor || '#FFFFFF',
        outputFormat: normalizedFormat,
        quality: Math.max(0.5, Math.min(1.0, quality)),
      });

      if (padded?.base64) {
        const paddedUri = await writeBase64TempFile(padded.base64, 'ds_fit', normalizedFormat);
        await embedImageDpiOnFile(paddedUri, normalizedFormat, dpi);
        if (createdTempUri && createdTempUri !== sourceUri) {
          deleteLocalFile(createdTempUri).catch(() => {});
        }
        const info = await FileSystem.getInfoAsync(paddedUri);
        return {
          uri: paddedUri,
          width: destPxWidth,
          height: destPxHeight,
          sizeBytes: info.size || 0,
          sizeFormatted: formatFileSize(info.size || 0),
          format: normalizedFormat,
          dpi,
        };
      }
    } catch (bridgeErr) {
      console.warn('Fit canvas padding fallback to cover crop:', bridgeErr?.message);
    }
  }

  // Step 3: Probe dimensions for non-distorting cover crop (default 'fill' mode)
  const actions = [];

  if (crop && crop.width > 0 && crop.height > 0) {
    actions.push({
      crop: {
        originX: Math.max(0, Math.round(crop.originX)),
        originY: Math.max(0, Math.round(crop.originY)),
        width: Math.round(crop.width),
        height: Math.round(crop.height),
      },
    });
  } else if (destPxWidth > 0 && destPxHeight > 0) {
    try {
      const probe = await ImageManipulator.manipulateAsync(workingUri, [], {
        compress: 1.0,
        format: ImageManipulator.SaveFormat.JPEG,
      });

      const autoCrop = computeCoverCrop(probe.width, probe.height, destPxWidth, destPxHeight, {
        zoom,
        verticalFocus,
        horizontalFocus,
      });

      if (autoCrop && (autoCrop.width < probe.width || autoCrop.height < probe.height)) {
        actions.push({ crop: autoCrop });
      }

      if (probe.uri && probe.uri !== workingUri && probe.uri !== sourceUri) {
        deleteLocalFile(probe.uri).catch(() => {});
      }
    } catch {
      // Proceed with direct resize if probe fails
    }
  }

  if (destPxWidth > 0 && destPxHeight > 0) {
    actions.push({
      resize: {
        width: destPxWidth,
        height: destPxHeight,
      },
    });
  }

  const result = await ImageManipulator.manipulateAsync(workingUri, actions, {
    compress: Math.max(0.1, Math.min(1.0, quality)),
    format: exportFormat,
  });

  await embedImageDpiOnFile(result.uri, normalizedFormat, dpi);

  if (createdTempUri && createdTempUri !== sourceUri && createdTempUri !== result.uri) {
    deleteLocalFile(createdTempUri).catch(() => {});
  }

  const fileInfo = await FileSystem.getInfoAsync(result.uri);

  return {
    uri: result.uri,
    width: result.width,
    height: result.height,
    sizeBytes: fileInfo.size || 0,
    sizeFormatted: formatFileSize(fileInfo.size || 0),
    format: normalizedFormat,
    dpi,
  };
};
