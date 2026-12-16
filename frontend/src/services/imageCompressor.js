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
  dimensions,
  targetKB = 50,
  format = 'jpg',
  enforceMaxKBOnly = false,
  preserveDimensions = false,
  dpi = null,
  onProgress = null,
  shouldCancel = () => false,
}) => {
  if (!sourceUri) {
    throw new Error('sourceUri is required for image compression');
  }

  if (!Number.isFinite(targetKB) || targetKB <= 0) throw new Error('Invalid size limit.');
  const checkCancelled = () => {
    if (shouldCancel()) throw new Error('Compression cancelled');
  };
  checkCancelled();
  const targetBytes = targetKB * 1024;
  const initialInfo = await FileSystem.getInfoAsync(sourceUri);
  const initialSizeBytes = initialInfo.size || 0;

  const normalizedFmt = (format || 'jpg').toLowerCase();
  const isPng = normalizedFmt === 'png';
  const saveFormat = resolveSaveFormat(normalizedFmt);

  // Normalized picker output already has post-rotation dimensions.
  let { width: origWidth, height: origHeight } = dimensions || {};
  if (!(origWidth > 0 && origHeight > 0)) {
    const probe = await ImageManipulator.manipulateAsync(sourceUri, [], {
      compress: 1, format: ImageManipulator.SaveFormat.JPEG,
    });
    origWidth = probe.width;
    origHeight = probe.height;
    if (probe.uri !== sourceUri) deleteLocalFile(probe.uri).catch(() => {});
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
      const destTmp = `${FileSystem.cacheDirectory}ds_fast_${Date.now()}.${normalizedFmt}`;
      try {
        await FileSystem.copyAsync({ from: sourceUri, to: destTmp });
        await embedImageDpiOnFile(destTmp, normalizedFmt, dpi);
        fastUri = destTmp;
      } catch (error) {
        await deleteLocalFile(destTmp).catch(() => {});
        throw error;
      }
    }
    const postInfo = await FileSystem.getInfoAsync(fastUri);
    const finalBytes = postInfo.size || initialSizeBytes;
    if (finalBytes <= targetBytes) {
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
    if (fastUri !== sourceUri) await deleteLocalFile(fastUri).catch(() => {});

  }

  const tempUrisToCleanup = [];
  const runManipulate = async (scale, qualityVal) => {
    checkCancelled();
    const actions = [];
    if (scale < 0.995) {
      const targetW = Math.min(origWidth, Math.max(1, Math.round(origWidth * scale)));
      actions.push({ resize: { width: targetW } });
    }
    const res = await ImageManipulator.manipulateAsync(sourceUri, actions, {
      compress: isPng ? 1.0 : qualityVal,
      format: saveFormat,
    });
    if (!res.uri || res.uri === sourceUri) throw new Error('Unable to create a compressed copy.');
    tempUrisToCleanup.push(res.uri);
    checkCancelled();
    if (dpi) {
      await embedImageDpiOnFile(res.uri, normalizedFmt, dpi);
    }
    const info = await FileSystem.getInfoAsync(res.uri);
    if (!info.size) throw new Error('Unable to measure the compressed image.');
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
    ? [1.0]
    : isPng
    ? [1.0, 0.78, 0.6, 0.45, 0.34, 0.25, 0.18]
    : rawRatio < 0.04
    ? [0.65, 0.45, 0.32, 0.22, 0.14]
    : [1.0, 0.82, 0.64, 0.48, 0.35, 0.24, 0.15];

  let bestResult = null;
  let smallestCandidate = null;
  let progressTick = 0;
  const estimatedTotal = candidateScales.length + (isPng ? 0 : 7);

  let outputUri;
  try {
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
      if (minProbe.sizeBytes > targetBytes) {
        // Cannot hit target at this resolution even at q=0.14; step down scale immediately
        continue;
      }

      // Also test high quality (0.94) once at this viable resolution
      onProgress?.(++progressTick, estimatedTotal);
      const maxProbe = await runManipulate(scale, 0.94);
      if (!smallestCandidate || maxProbe.sizeBytes < smallestCandidate.sizeBytes) {
        smallestCandidate = maxProbe;
      }
      if (maxProbe.sizeBytes <= targetBytes) {
        bestResult = maxProbe;
        break;
      }

      // Track the highest quality that fits, even when file sizes tie.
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
          if (!bestResult || cand.quality > bestResult.quality) {
            bestResult = cand;
          }
          lowQ = midQ;
        } else {
          if (!enforceMaxKBOnly && !bestResult) {
            bestResult = cand;
          }
          highQ = midQ;
        }

        if (bestResult && Math.abs(targetBytes - bestResult.sizeBytes) / targetBytes < 0.005) {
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

    checkCancelled();
    outputUri = bestResult.uri;
  } finally {
    for (const uri of tempUrisToCleanup) {
      if (uri !== outputUri && uri !== sourceUri) deleteLocalFile(uri).catch(() => {});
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
