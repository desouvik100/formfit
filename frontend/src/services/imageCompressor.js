/**
 * Image Compressor Service
 * Highest-resolution-first binary search engine across quality and proportional dimension scaling,
 * preserving DPI metadata and honoring exact strict KB ceilings across JPG, PNG, and WEBP.
 */

import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { formatFileSize } from '../utils/unitConverter';
import { deleteLocalFile } from '../utils/fileUtils';
import { embedImageDpiOnFile } from '../utils/imageMetadata';

export const COMPRESSION_PRESETS = [
  { label: '10 KB', targetKB: 10, description: 'Online exam portals & thumb impressions' },
  { label: '20 KB', targetKB: 20, description: 'Standard government application forms' },
  { label: '50 KB', targetKB: 50, description: 'ID cards & job application uploads' },
  { label: '100 KB', targetKB: 100, description: 'High-clarity document attachments' },
  { label: '200 KB', targetKB: 200, description: 'Email-friendly photo compress' },
  { label: '500 KB', targetKB: 500, description: 'Web presentation & portfolio balance' },
];

const resolveSaveFormat = (format = 'jpg') => {
  const f = (format || 'jpg').toLowerCase();
  if (f === 'png') return ImageManipulator.SaveFormat.PNG;
  if (f === 'webp' && ImageManipulator.SaveFormat.WEBP) return ImageManipulator.SaveFormat.WEBP;
  return ImageManipulator.SaveFormat.JPEG;
};

/**
 * Compress an image cleanly to targetKB, keeping maximum resolution possible before scaling down.
 */
export const compressImageToTarget = async ({
  sourceUri,
  targetKB = 50,
  format = 'jpg',
  enforceMaxKBOnly = false,
  preserveDimensions = false,
  dpi = null,
  onProgress = null,
}) => {
  if (!sourceUri) {
    throw new Error('sourceUri is required for image compression');
  }

  const targetBytes = targetKB * 1024;
  const initialInfo = await FileSystem.getInfoAsync(sourceUri);
  const initialSizeBytes = initialInfo.size || 0;

  const normalizedFmt = (format || 'jpg').toLowerCase();
  const isPng = normalizedFmt === 'png';
  const saveFormat = resolveSaveFormat(normalizedFmt);

  // Probe true post-EXIF dimensions
  let origWidth = 1200;
  let origHeight = 1200;
  try {
    const probe = await ImageManipulator.manipulateAsync(sourceUri, [], {
      compress: 1.0,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    if (probe.width) origWidth = probe.width;
    if (probe.height) origHeight = probe.height;
    if (probe.uri && probe.uri !== sourceUri) {
      deleteLocalFile(probe.uri).catch(() => {});
    }
  } catch (err) {
    console.warn('Could not probe original dimensions:', err);
  }

  const srcLower = sourceUri.toLowerCase();
  const sameFormat =
    (normalizedFmt === 'png' && srcLower.endsWith('.png')) ||
    (normalizedFmt === 'webp' && srcLower.endsWith('.webp')) ||
    (normalizedFmt === 'jpg' && (srcLower.endsWith('.jpg') || srcLower.endsWith('.jpeg')));

  // Already within ceiling and matching requested format: preserve pixels & embed DPI if requested
  if (
    sameFormat &&
    initialSizeBytes > 0 &&
    initialSizeBytes <= targetBytes &&
    (enforceMaxKBOnly || preserveDimensions)
  ) {
    let fastUri = sourceUri;
    if (dpi && (normalizedFmt === 'jpg' || normalizedFmt === 'png')) {
      try {
        const destTmp = `${FileSystem.cacheDirectory}ff_fast_${Date.now()}.${normalizedFmt}`;
        await FileSystem.copyAsync({ from: sourceUri, to: destTmp });
        await embedImageDpiOnFile(destTmp, normalizedFmt, dpi);
        fastUri = destTmp;
      } catch {
        fastUri = sourceUri;
      }
    }
    const postInfo = await FileSystem.getInfoAsync(fastUri);
    const finalBytes = postInfo.size || initialSizeBytes;
    return {
      uri: fastUri,
      sizeBytes: finalBytes,
      sizeFormatted: formatFileSize(finalBytes),
      initialSizeBytes,
      initialSizeFormatted: formatFileSize(initialSizeBytes),
      qualityUsed: 1.0,
      percentReduced: 0,
      achieved: finalBytes <= targetBytes,
      width: origWidth,
      height: origHeight,
      targetKB,
      dpi: normalizedFmt === 'webp' ? null : dpi || null,
    };
  }

  const tempUrisToCleanup = [];
  const runManipulate = async (scale, qualityVal) => {
    const actions = [];
    if (scale < 0.995) {
      const targetW = Math.max(48, Math.round(origWidth * scale));
      actions.push({ resize: { width: targetW } });
    }
    const res = await ImageManipulator.manipulateAsync(sourceUri, actions, {
      compress: isPng ? 1.0 : qualityVal,
      format: saveFormat,
    });
    tempUrisToCleanup.push(res.uri);
    if (dpi) {
      await embedImageDpiOnFile(res.uri, normalizedFmt, dpi);
    }
    const info = await FileSystem.getInfoAsync(res.uri);
    return {
      uri: res.uri,
      sizeBytes: info.size || 0,
      quality: qualityVal,
      width: res.width,
      height: res.height,
    };
  };

  // Scale ladder starts at 1.0 (full resolution!) unless image is massive vs tiny target
  const rawRatio = initialSizeBytes > 0 ? targetBytes / initialSizeBytes : 0.5;
  const candidateScales = preserveDimensions
    ? [1.0, 0.85, 0.7]
    : isPng
    ? [1.0, 0.78, 0.6, 0.45, 0.34, 0.25, 0.18]
    : rawRatio < 0.04
    ? [0.65, 0.45, 0.32, 0.22, 0.14]
    : [1.0, 0.82, 0.64, 0.48, 0.35, 0.24, 0.15];

  let bestResult = null;
  let smallestCandidate = null;
  let progressTick = 0;
  const estimatedTotal = isPng ? candidateScales.length : 10;

  for (let sIdx = 0; sIdx < candidateScales.length; sIdx++) {
    const scale = candidateScales[sIdx];

    if (isPng) {
      progressTick++;
      onProgress?.(Math.min(progressTick, estimatedTotal), estimatedTotal);
      const cand = await runManipulate(scale, 1.0);
      if (!smallestCandidate || cand.sizeBytes < smallestCandidate.sizeBytes) {
        smallestCandidate = cand;
      }
      if (cand.sizeBytes <= targetBytes) {
        bestResult = cand;
        break;
      }
      continue;
    }

    // Fast viability probe at minimum readable JPEG quality (0.14) before investing binary steps
    progressTick++;
    onProgress?.(Math.min(progressTick, estimatedTotal), estimatedTotal);
    const minProbe = await runManipulate(scale, 0.14);
    if (!smallestCandidate || minProbe.sizeBytes < smallestCandidate.sizeBytes) {
      smallestCandidate = minProbe;
    }
    if (minProbe.sizeBytes > targetBytes && sIdx < candidateScales.length - 1) {
      // Cannot hit target at this resolution even at q=0.14; step down scale immediately
      continue;
    }

    // Also test high quality (0.94) once at this viable resolution
    const maxProbe = await runManipulate(scale, 0.94);
    if (!smallestCandidate || maxProbe.sizeBytes < smallestCandidate.sizeBytes) {
      smallestCandidate = maxProbe;
    }
    if (maxProbe.sizeBytes <= targetBytes) {
      bestResult = maxProbe;
      break;
    }

    // 6-step precision binary search between 0.14 and 0.94 to land right under targetBytes
    let lowQ = 0.14;
    let highQ = 0.94;
    bestResult = minProbe.sizeBytes <= targetBytes ? minProbe : null;

    for (let step = 0; step < 6; step++) {
      progressTick++;
      onProgress?.(Math.min(progressTick, estimatedTotal), estimatedTotal);
      const midQ = (lowQ + highQ) / 2;
      const cand = await runManipulate(scale, midQ);
      if (!smallestCandidate || cand.sizeBytes < smallestCandidate.sizeBytes) {
        smallestCandidate = cand;
      }

      if (cand.sizeBytes <= targetBytes) {
        if (!bestResult || cand.sizeBytes > bestResult.sizeBytes) {
          bestResult = cand;
        }
        lowQ = midQ;
      } else {
        if (!enforceMaxKBOnly && !bestResult) {
          bestResult = cand;
        }
        highQ = midQ;
      }

      if (bestResult && Math.abs(targetBytes - bestResult.sizeBytes) / targetBytes < 0.03) {
        break;
      }
    }

    if (bestResult && (!enforceMaxKBOnly || bestResult.sizeBytes <= targetBytes)) {
      break;
    }
  }

  if (!bestResult || (enforceMaxKBOnly && bestResult.sizeBytes > targetBytes && smallestCandidate)) {
    bestResult = smallestCandidate;
  }

  // Cleanup unused temp files
  for (const tempUri of tempUrisToCleanup) {
    if (bestResult && tempUri !== bestResult.uri && tempUri !== sourceUri) {
      deleteLocalFile(tempUri).catch(() => {});
    }
  }

  const achieved = enforceMaxKBOnly
    ? bestResult.sizeBytes <= targetBytes
    : Math.abs(bestResult.sizeBytes - targetBytes) / targetBytes <= 0.25;

  const percentReduced =
    initialSizeBytes > 0
      ? Math.round(((initialSizeBytes - bestResult.sizeBytes) / initialSizeBytes) * 100)
      : 0;

  return {
    uri: bestResult.uri,
    sizeBytes: bestResult.sizeBytes,
    sizeFormatted: formatFileSize(bestResult.sizeBytes),
    initialSizeBytes,
    initialSizeFormatted: formatFileSize(initialSizeBytes),
    qualityUsed: Number((bestResult.quality || 0.8).toFixed(2)),
    percentReduced,
    achieved,
    width: bestResult.width,
    height: bestResult.height,
    targetKB,
    dpi: normalizedFmt === 'webp' ? null : dpi || null,
  };
};
