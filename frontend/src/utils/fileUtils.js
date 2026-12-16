/**
 * DocSahayak Local File Storage & Sharing Utilities
 * Multi-layer fallback for Android scoped storage & cache URIs.
 */

import { Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { formatFileSize } from './unitConverter';
import { base64ToUint8 } from './zipUtils';

export const DOCSAHAYAK_DIR = `${FileSystem.documentDirectory}docsahayak_exports/`;

/**
 * Ensure destination directory exists
 */
export const ensureDirectoryExists = async (dir = DOCSAHAYAK_DIR) => {
  try {
    const dirInfo = await FileSystem.getInfoAsync(dir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
  } catch {
    // Already exists or created
  }
  return dir;
};

/**
 * Convert Uint8Array to base64 string safely without stack overflow or slow O(n^2) concatenation
 */
export const uint8ToBase64 = (bytes) => {
  const chunks = [];
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode.apply(null, chunk));
  }
  return btoa(chunks.join(''));
};

/**
 * Write a raw base64 string to a temporary cache file (used by image pixel processors)
 */
export const writeBase64TempFile = async (base64Data, prefix = 'ds_tmp', ext = 'jpg') => {
  const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
  const cleanExt = ext.replace(/^\./, '').toLowerCase();
  const tempUri = `${FileSystem.cacheDirectory}${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${cleanExt}`;
  await FileSystem.writeAsStringAsync(tempUri, cleanBase64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return tempUri;
};

/**
 * Read a local image/file URI as base64 string
 */
export const readFileAsBase64 = async (uri) => {
  try {
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    const res = await fetch(uri);
    const buf = await res.arrayBuffer();
    return uint8ToBase64(new Uint8Array(buf));
  }
};

/**
 * Save an output file to permanent local DocSahayak storage
 * Includes streaming fallback when Android OS rejects copyAsync from cache/Print
 */
export const saveExportedFile = async (
  sourceUri,
  fileNamePrefix = 'docsahayak_export',
  extension = 'jpg'
) => {
  const timestamp = Date.now();
  const sanitizedExt = extension.replace(/^\./, '').toLowerCase();
  const destFileName = `${fileNamePrefix}_${timestamp}.${sanitizedExt}`;

  await ensureDirectoryExists();
  const destUri = `${DOCSAHAYAK_DIR}${destFileName}`;

  // Strategy 1: Fast native copyAsync
  try {
    await FileSystem.copyAsync({
      from: sourceUri,
      to: destUri,
    });

    const fileInfo = await FileSystem.getInfoAsync(destUri);
    return {
      success: true,
      uri: destUri,
      fileName: destFileName,
      sizeBytes: fileInfo.size || 0,
      sizeFormatted: formatFileSize(fileInfo.size || 0),
      createdAt: timestamp,
    };
  } catch {
    // Android cache/Print or scoped storage might reject direct copyAsync
  }

  // Strategy 2: Stream bytes via fetch (native OkHttp FileInputStream on Android)
  try {
    const response = await fetch(sourceUri);
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const base64 = uint8ToBase64(bytes);

    await FileSystem.writeAsStringAsync(destUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    return {
      success: true,
      uri: destUri,
      fileName: destFileName,
      sizeBytes: bytes.byteLength,
      sizeFormatted: formatFileSize(bytes.byteLength),
      createdAt: timestamp,
    };
  } catch (streamErr) {
    console.log('Stream byte transfer fallback attempted:', streamErr?.message);
  }

  // Strategy 3: Modern File API if available
  try {
    const { File: ModernFile } = require('expo-file-system');
    if (ModernFile) {
      const srcFile = new ModernFile(sourceUri);
      const destFile = new ModernFile(destUri);
      await srcFile.copy(destFile);
      return {
        success: true,
        uri: destUri,
        fileName: destFileName,
        sizeBytes: destFile.size || 0,
        sizeFormatted: formatFileSize(destFile.size || 0),
        createdAt: timestamp,
      };
    }
  } catch {}

  throw new Error('Could not save a permanent copy. Check free space and try again.');
};

/**
 * Get accurate file metadata from disk
 */
export const getFileMetadata = async (fileUri) => {
  try {
    const info = await FileSystem.getInfoAsync(fileUri);
    if (info.exists) {
      return {
        exists: true,
        sizeBytes: info.size || 0,
        sizeFormatted: formatFileSize(info.size || 0),
        modificationTime: info.modificationTime,
      };
    }
  } catch {}

  try {
    const res = await fetch(fileUri);
    const buf = await res.arrayBuffer();
    return {
      exists: true,
      sizeBytes: buf.byteLength || 0,
      sizeFormatted: formatFileSize(buf.byteLength || 0),
    };
  } catch {}

  return { exists: false, sizeBytes: 0, sizeFormatted: '0 B' };
};

/**
 * Open native system Share dialog
 */
export const shareFile = async (
  fileUri,
  mimeType = 'image/jpeg',
  dialogTitle = 'Share DocSahayak Document'
) => {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not available on this device');
  }

  await Sharing.shareAsync(fileUri, {
    mimeType,
    dialogTitle,
    UTI: mimeType === 'application/pdf' ? 'com.adobe.pdf' : 'public.jpeg',
  });
};

/**
 * Open a PDF directly in native OS reader (Android content:// Intent / iOS Preview) with print & share fallbacks
 */
export const viewPdfDocument = async (fileUri, documentName = 'Document') => {
  if (!fileUri) {
    throw new Error('Missing PDF file location.');
  }

  // Strategy 1 (Android): Launch native system PDF viewer directly via content:// URI
  if (Platform.OS === 'android') {
    try {
      const contentUri = await FileSystem.getContentUriAsync(fileUri);
      if (contentUri) {
        const supported = await Linking.canOpenURL(contentUri);
        if (supported) {
          await Linking.openURL(contentUri);
          return true;
        }
      }
    } catch (androidErr) {
      console.warn('Android native PDF intent fallback:', androidErr?.message);
    }
  }

  // Strategy 2: System Print / Visual Page Preview (supports multi-page pinch/zoom preview on both iOS & Android)
  try {
    if (Print && Print.printAsync) {
      await Print.printAsync({ uri: fileUri });
      return true;
    }
  } catch (err) {
    console.warn('Print preview fallback:', err?.message);
  }

  // Strategy 3: OS Share sheet fallback
  try {
    await shareFile(fileUri, 'application/pdf', `Open ${documentName}`);
    return true;
  } catch {
    throw new Error('Unable to open PDF viewer on this device.');
  }
};

/**
 * Delete a file safely
 */
export const deleteLocalFile = async (fileUri) => {
  if (!fileUri) return false;
  try {
    const info = await FileSystem.getInfoAsync(fileUri);
    if (info.exists) {
      await FileSystem.deleteAsync(fileUri, { idempotent: true });
    }
    return true;
  } catch {
    try {
      const { File: ModernFile } = require('expo-file-system');
      if (ModernFile) {
        const f = new ModernFile(fileUri);
        await f.delete();
        return true;
      }
    } catch {}
    return false;
  }
};

/**
 * Scan on-disk storage directory for any exported documents
 */
export const listDiskExportedFiles = async () => {
  try {
    await ensureDirectoryExists();
    const fileNames = await FileSystem.readDirectoryAsync(DOCSAHAYAK_DIR);
    const items = [];

    for (const name of fileNames) {
      try {
        const uri = `${DOCSAHAYAK_DIR}${name}`;
        const info = await FileSystem.getInfoAsync(uri);

        if (info.exists && !info.isDirectory) {
          const ext = name.split('.').pop()?.toLowerCase() || 'jpg';
          let tool = 'photo';
          if (ext === 'pdf') {
            tool = name.includes('compressed') ? 'pdf-compress' : 'pdf';
          } else if (ext === 'zip') {
            tool = 'pdf-to-images';
          } else if (ext === 'docx' || ext === 'doc') {
            tool = 'pdf-to-docx';
          } else if (name.includes('signature')) {
            tool = 'signature';
          } else if (name.includes('compressed') || name.includes('compressor')) {
            tool = 'compressor';
          } else if (name.includes('passport')) {
            tool = 'passport';
          }

          const modTime = info.modificationTime
            ? (info.modificationTime > 1e11 ? info.modificationTime : info.modificationTime * 1000)
            : Date.now();

          items.push({
            id: `disk_${name}`,
            fileName: name,
            uri,
            tool,
            sizeBytes: info.size || 0,
            sizeFormatted: formatFileSize(info.size || 0),
            format: ext,
            createdAt: modTime,
          });
        }
      } catch {
        // Skip unreadable individual file
      }
    }

    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    console.warn('Failed to scan disk exports directory:', err?.message);
    return [];
  }
};

/**
 * Stage a picked/external file URI into app-scoped FileSystem.cacheDirectory so native
 * FileSystem.uploadAsync and Expo file APIs always have read access on Android (Expo Go & standalone).
 */
export const stageReadableFileForUpload = async (sourceUri, expectedExt = '.pdf', maskName = false) => {
  const cleanExt = expectedExt.startsWith('.') ? expectedExt.toLowerCase() : `.${expectedExt.toLowerCase()}`;
  const inScopedCache =
    Boolean(FileSystem.cacheDirectory) && sourceUri.startsWith(FileSystem.cacheDirectory);
  const inScopedDocs =
    Boolean(FileSystem.documentDirectory) && sourceUri.startsWith(FileSystem.documentDirectory);
  const hasExpectedExt = sourceUri.toLowerCase().split('?')[0].endsWith(cleanExt);

  if (!maskName && (inScopedCache || inScopedDocs) && hasExpectedExt) {
    try {
      const info = await FileSystem.getInfoAsync(sourceUri);
      if (info?.exists && (info.size || 0) > 0) {
        return { uri: sourceUri, isTemp: false };
      }
    } catch {
      // Fall through to staging copy
    }
  }

  const destUri = `${FileSystem.cacheDirectory}ds_upload_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${cleanExt}`;

  // Layer 1: Native copyAsync (works when within app scope)
  try {
    await FileSystem.copyAsync({ from: sourceUri, to: destUri });
    const info = await FileSystem.getInfoAsync(destUri);
    if (info?.exists && (info.size || 0) > 0) {
      return { uri: destUri, isTemp: true };
    }
  } catch {
    // DocumentPicker paths outside ExponentFileSystem scope fail here on Expo Go
  }

  // A failed privacy copy (e.g. full storage) must not trigger a heap-sized retry.
  if (maskName && (inScopedCache || inScopedDocs)) {
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
    throw new Error('Cannot prepare a private upload copy. Check available storage.');
  }

  // Layer 2: Fetch stream (OkHttp reads /cache/DocumentPicker and content:// directly) -> write to app cache
  try {
    const res = await fetch(sourceUri);
    const buffer = await res.arrayBuffer();
    if (buffer && buffer.byteLength > 0) {
      const bytes = new Uint8Array(buffer);
      let wrote = false;
      try {
        const { File: ModernFile } = require('expo-file-system');
        if (ModernFile) {
          const destFile = new ModernFile(destUri);
          await destFile.write(bytes);
          wrote = true;
        }
      } catch {
        wrote = false;
      }
      if (!wrote) {
        await FileSystem.writeAsStringAsync(destUri, uint8ToBase64(bytes), {
          encoding: FileSystem.EncodingType.Base64,
        });
      }
      return { uri: destUri, isTemp: true };
    }
  } catch {
    // Fall through to Layer 3
  }

  // Layer 3: Modern Expo File byte reader
  try {
    const { File: ModernFile } = require('expo-file-system');
    if (ModernFile) {
      const srcFile = new ModernFile(sourceUri);
      const bytes = await srcFile.bytes();
      if (bytes && bytes.length > 0) {
        await FileSystem.writeAsStringAsync(destUri, uint8ToBase64(bytes), {
          encoding: FileSystem.EncodingType.Base64,
        });
        return { uri: destUri, isTemp: true };
      }
    }
  } catch {}

  throw new Error('Could not read the selected file from Android storage. Please re-select the document and try again.');
};

/**
 * Derive a clean file name and extension from an arbitrary file://, content://, or path URI.
 */
export const extractFileNameFromUri = (uri = '', fallback = 'Document') => {
  try {
    const clean = decodeURIComponent(String(uri).split('?')[0]);
    const tail = clean.split('/').filter(Boolean).pop();
    if (tail && tail.includes('.')) return tail;
  } catch {}
  return fallback;
};

/**
 * Safely read any local, cache, DocumentPicker, or Android content:// URI as a Uint8Array on-device.
 */
export const readFileAsUint8Array = async (sourceUri, expectedExt = '') => {
  if (!sourceUri) {
    throw new Error('No file URI was provided.');
  }

  let staged = null;
  try {
    const ext = expectedExt || (sourceUri.toLowerCase().includes('.docx') ? '.docx' : sourceUri.toLowerCase().includes('.doc') ? '.doc' : '.pdf');
    staged = await stageReadableFileForUpload(sourceUri, ext);
    const base64 = await readFileAsBase64(staged.uri);
    return base64ToUint8(base64);
  } catch {
    // Direct fallback if already readable as base64 or fetchable
    const base64 = await readFileAsBase64(sourceUri);
    return base64ToUint8(base64);
  } finally {
    if (staged?.isTemp && staged.uri) {
      FileSystem.deleteAsync(staged.uri, { idempotent: true }).catch(() => {});
    }
  }
};
