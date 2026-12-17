/**
 * DocSahayak Signature Studio Engine
 * Aspect-preserving signature fitting + real Canvas 2D shadow-free ink cleaning + strict KB optimization.
 */

import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { compressImageToTarget } from './imageCompressor';
import { formatFileSize, toPixels } from '../utils/unitConverter';
import { deleteLocalFile, readFileAsBase64, writeBase64TempFile } from '../utils/fileUtils';
import { embedImageDpiOnFile } from '../utils/imageMetadata';

/**
 * Clean, remove paper shadow/greyness, sharpen ink contrast, aspect-fit & optimize signature image
 */
export const processSignature = async ({
  sourceUri,
  crop = null,
  rotateDegrees = 0,
  targetWidth = 140,
  targetHeight = 60,
  unit = 'px',
  dpi = 300,
  threshold = 60, // 20 to 90
  contrast = 'high', // 'normal' | 'high' | 'maximum'
  invert = false,
  targetMaxKB = 20,
  canvasBridge = null,
}) => {
  if (!sourceUri) {
    throw new Error('No signature image provided.');
  }

  const destPxWidth = Math.max(40, toPixels(targetWidth, unit, dpi) || 140);
  const destPxHeight = Math.max(20, toPixels(targetHeight, unit, dpi) || 60);

  const preActions = [];
  if (rotateDegrees && rotateDegrees % 360 !== 0) {
    preActions.push({ rotate: rotateDegrees });
  }
  if (crop && crop.width > 0 && crop.height > 0) {
    preActions.push({
      crop: {
        originX: Math.max(0, Math.round(crop.originX)),
        originY: Math.max(0, Math.round(crop.originY)),
        width: Math.round(crop.width),
        height: Math.round(crop.height),
      },
    });
  }

  // Probe oriented source first without distorting aspect ratio
  const oriented = await ImageManipulator.manipulateAsync(sourceUri, preActions, {
    compress: 0.98,
    format: ImageManipulator.SaveFormat.JPEG,
  });

  let workingUri = oriented.uri;
  let pixelFiltered = false;

  // Uniformly pre-scale giant camera photos down to at most ~2x target before sending base64 to Canvas Bridge
  const maxAllowedEdge = Math.max(destPxWidth, destPxHeight) * 2.5;
  if (oriented.width > maxAllowedEdge || oriented.height > maxAllowedEdge) {
    const downScale = Math.min(maxAllowedEdge / oriented.width, maxAllowedEdge / oriented.height);
    const scaled = await ImageManipulator.manipulateAsync(
      oriented.uri,
      [{ resize: { width: Math.max(60, Math.round(oriented.width * downScale)) } }],
      { compress: 0.96, format: ImageManipulator.SaveFormat.JPEG }
    );
    if (oriented.uri !== sourceUri) {
      deleteLocalFile(oriented.uri).catch(() => {});
    }
    workingUri = scaled.uri;
  }

  // Real Canvas 2D aspect-preserving fit onto clean paper + adaptive ink extraction
  if (canvasBridge && typeof canvasBridge.cleanSignature === 'function') {
    try {
      const base64 = await readFileAsBase64(workingUri);
      const cleaned = await canvasBridge.cleanSignature({
        base64,
        mimeType: 'image/jpeg',
        targetWidth: destPxWidth,
        targetHeight: destPxHeight,
        threshold,
        contrast,
        invert,
      });

      if (cleaned?.base64) {
        const filteredUri = await writeBase64TempFile(cleaned.base64, 'sig_clean', 'jpg');
        if (workingUri !== sourceUri) {
          deleteLocalFile(workingUri).catch(() => {});
        }
        workingUri = filteredUri;
        pixelFiltered = true;
      }
    } catch (bridgeErr) {
      console.warn('Pixel signature filter warning:', bridgeErr?.message);
    }
  }

  // Fallback aspect-preserving fit if canvas bridge failed
  if (!pixelFiltered) {
    const fitted = await ImageManipulator.manipulateAsync(
      workingUri,
      [{ resize: { width: destPxWidth } }],
      { compress: 0.94, format: ImageManipulator.SaveFormat.JPEG }
    );
    if (workingUri !== sourceUri) {
      deleteLocalFile(workingUri).catch(() => {});
    }
    workingUri = fitted.uri;
  }

  // Strict KB enforcement WITHOUT crushing requested pixel dimensions unless necessary
  if (targetMaxKB && targetMaxKB > 0) {
    const compressionResult = await compressImageToTarget({
      sourceUri: workingUri,
      targetKB: targetMaxKB,
      format: 'jpg',
      enforceMaxKBOnly: true,
      preserveDimensions: true,
      dimensions: pixelFiltered ? {width:destPxWidth, height:destPxHeight} : undefined,
      dpi,
    });

    if (workingUri !== sourceUri && workingUri !== compressionResult.uri) {
      deleteLocalFile(workingUri).catch(() => {});
    }

    return {
      uri: compressionResult.uri,
      width: compressionResult.width || destPxWidth,
      height: compressionResult.height || destPxHeight,
      sizeBytes: compressionResult.sizeBytes,
      sizeFormatted: compressionResult.sizeFormatted,
      dpi,
      threshold,
      contrast,
      pixelFiltered,
      targetMaxKB,
      validated: compressionResult.sizeBytes <= targetMaxKB * 1024,
    };
  }

  await embedImageDpiOnFile(workingUri, 'jpg', dpi);
  const fileInfo = await FileSystem.getInfoAsync(workingUri);
  return {
    uri: workingUri,
    width: destPxWidth,
    height: destPxHeight,
    sizeBytes: fileInfo.size || 0,
    sizeFormatted: formatFileSize(fileInfo.size || 0),
    dpi,
    threshold,
    contrast,
    pixelFiltered,
    targetMaxKB: null,
    validated: true,
  };
};
