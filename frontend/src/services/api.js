import { usableEntitlement } from '../utils/entitlements';
/**
 * FormFit Backend API Client
 * Configured per FRONTEND_INTEGRATION.md & API_CONTRACT.md
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import { BACKEND_URL, API_ENDPOINTS } from '../config/api';
import { checkBackendConnection, initializeApp } from './backendService';
import { getCachedConfig, fetchAndCacheConfig, getDefaultConfig } from './configService';
import { ensureDirectoryExists, uint8ToBase64, stageReadableFileForUpload } from '../utils/fileUtils';

export { BACKEND_URL, API_ENDPOINTS, checkBackendConnection, initializeApp, getCachedConfig, fetchAndCacheConfig };

export const DEFAULT_CONFIG = getDefaultConfig();

/**
 * Timeout-guarded fetch
 */
const fetchWithTimeout = async (url, options = {}, timeoutMs = 15000) => {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    throw error;
  }
};

/**
 * 1. Health Check
 * GET /api/v1/health
 */
export const checkHealth = async () => {
  const res = await checkBackendConnection();
  if (res.online) {
    return {
      isOnline: true,
      status: res.data?.status || 'operational',
      database: res.data?.database || 'connected',
      version: res.data?.version || '1.0.0',
      timestamp: res.data?.timestamp,
    };
  }
  return {
    isOnline: false,
    status: 'offline',
    error: res.error || 'Cannot reach FormFit server',
  };
};

/**
 * 2. Remote Configuration (with 1-hour caching)
 * GET /api/v1/config
 */
export const getRemoteConfig = async (forceRefresh = false) => {
  if (forceRefresh) {
    const fresh = await fetchAndCacheConfig();
    return { data: fresh, fromCache: false, isOnline: true };
  }
  const config = await getCachedConfig();
  return { data: config, fromCache: true, isOnline: true };
};

/**
 * 3. Feedback Submission
 * POST /api/v1/feedback
 */
export const submitFeedback = async ({ category, message }) => {
  if (!category || !message) {
    throw new Error('Please select a category and enter your message.');
  }

  if (message.trim().length < 10) {
    throw new Error('Feedback message must be at least 10 characters.');
  }

  if (message.trim().length > 2000) {
    throw new Error('Feedback message cannot exceed 2000 characters.');
  }

  const payload = {
    category,
    message: message.trim(),
    appVersion: Constants.expoConfig?.version || '1.0.0',
    deviceInfo: {
      platform: Platform.OS,
      osVersion: String(Platform.Version),
      deviceModel: Platform.constants?.Model || 'Android Device',
    },
  };

  try {
    const res = await fetchWithTimeout(
      API_ENDPOINTS.FEEDBACK,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      8000
    );

    const json = await res.json();

    if (!res.ok) {
      if (res.status === 429) {
        throw new Error('Rate limit exceeded: Maximum 5 feedback submissions per hour.');
      }
      throw new Error(json.message || 'Failed to submit feedback.');
    }

    return json;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Network timeout. Please check your WiFi connection.');
    }
    throw err;
  }
};

const getEntitlementHeaders = async () => {
  try {
    const raw = await AsyncStorage.getItem('@formfit_premium_status');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (usableEntitlement(parsed)) {
        return {
          'X-Purchase-Token': parsed.purchaseToken,
          ...(parsed.productId ? { 'X-Product-Id': parsed.productId } : {}),
        };
      }
    }
  } catch {}
  return {};
};

/**
 * 4. Premium Purchase Verification
 * POST /api/v1/premium/verify
 */
export const verifyPremiumPurchase = async ({
  purchaseToken,
  productId = 'formfit_premium_lifetime',
  productType = 'inapp',
}) => {
  if (!BACKEND_URL) throw new Error('Verification service unavailable.');
  const payload = {
    purchaseToken,
    productId,
    packageName: 'com.formfit.app',
    productType,
  };

  try {
    const res = await fetchWithTimeout(
      API_ENDPOINTS.PREMIUM_VERIFY,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      45000
    );

    const json = await res.json();

    if (!res.ok) {
      if (res.status === 400) {
        throw new Error(json.message || 'Invalid purchase token or purchase has been refunded.');
      }
      if (res.status === 403) {
        throw new Error('Premium verification is currently disabled by server policy.');
      }
      if (res.status === 502) {
        throw new Error('Google Play service unavailable. Please retry verification shortly.');
      }
      throw new Error(json.message || 'Verification failed.');
    }

    return json;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Verification timed out. Check your connection.');
    }
    throw err;
  }
};

/**
 * 5. PDF to DOCX Document Conversion
/**
 * 5. PDF to DOCX Document Conversion (Async with Job Polling)
 * POST /api/v1/documents/pdf-to-docx
 * GET /api/v1/documents/jobs/:jobId
 * GET /api/v1/documents/download/:jobId
 */
/**
 * Native multipart file upload helper using expo-file-system/legacy
 * Avoids React Native Android fetch FormDataPart errors ("Unsupported FormDataPart implementation")
 */
const uploadDocumentMultipart = async ({
  endpoint,
  fileUri,
  fileName = 'document.pdf',
  mimeType = 'application/pdf',
  defaultExt = '.pdf',
  headers = {},
}) => {
  if (!BACKEND_URL) throw new Error('Online conversion unavailable.');
  const lowerName = (fileName || '').toLowerCase();
  const extMatch = lowerName.match(/\.(pdf|docx|doc)$/);
  const ext = extMatch ? `.${extMatch[1]}` : defaultExt;
  const safeFileName = (fileName || `document${ext}`).replace(/[^\w.-]+/g, '_');

  let uploadUri = fileUri;
  let tempCopyUri = null;

  try {
    const staged = await stageReadableFileForUpload(fileUri, ext);
    uploadUri = staged.uri;
    if (staged.isTemp) {
      tempCopyUri = staged.uri;
    }

    const uploadType =
      FileSystem.FileSystemUploadType?.MULTIPART !== undefined
        ? FileSystem.FileSystemUploadType.MULTIPART
        : 1;

    try {
      const uploadResult = await FileSystem.uploadAsync(endpoint, uploadUri, {
        httpMethod: 'POST',
        uploadType,
        fieldName: 'file',
        mimeType,
        headers: {
          Accept: 'application/json',
          ...headers,
        },
      });

      let parsed = {};
      try {
        parsed = uploadResult.body ? JSON.parse(uploadResult.body) : {};
      } catch {
        parsed = { message: uploadResult.body || 'Unexpected server response.' };
      }

      return {
        ok: uploadResult.status >= 200 && uploadResult.status < 300,
        status: uploadResult.status,
        json: parsed,
      };
    } catch (uploadErr) {
      // A network failure can happen after the server has created a job.
      // Only switch transports if no native upload implementation was present.
      if (typeof FileSystem.uploadAsync === 'function') throw uploadErr;
      // Secondary upload transport via FormData + fetch
      const formData = new FormData();
      formData.append('file', {
        uri: uploadUri,
        name: safeFileName.toLowerCase().endsWith(ext) ? safeFileName : `${safeFileName}${ext}`,
        type: mimeType,
      });

      const res = await fetch(endpoint, {
        method: 'POST',
        body: formData,
        headers: {
          Accept: 'application/json',
          ...headers,
        },
      });
      const text = await res.text();
      let parsed = {};
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { message: text || uploadErr?.message || 'Upload failed.' };
      }

      return {
        ok: res.ok,
        status: res.status,
        json: parsed,
      };
    }
  } finally {
    if (tempCopyUri) {
      FileSystem.deleteAsync(tempCopyUri, { idempotent: true }).catch(() => {});
    }
  }
};

export const convertPdfToDocxApi = async ({
  fileUri,
  fileName = 'document.pdf',
  onProgress = null
}) => {
  if (!fileUri) {
    throw new Error('File URI is required.');
  }

  let jobId;

  try {
    const entitlementHeaders = await getEntitlementHeaders();
    const { ok, status, json: uploadJson } = await uploadDocumentMultipart({
      endpoint: API_ENDPOINTS.PDF_TO_DOCX,
      fileUri,
      fileName,
      mimeType: 'application/pdf',
      defaultExt: '.pdf',
      headers: entitlementHeaders,
    });

    if (!ok) {
      if (status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      }
      if (uploadJson.code === 'FILE_TOO_LARGE') {
        throw new Error(uploadJson.message || 'File size exceeds limit (25MB free, 100MB premium).');
      }
      if (uploadJson.code === 'INVALID_FILE_TYPE' || uploadJson.code === 'INVALID_MIME_TYPE') {
        throw new Error(uploadJson.message || 'Invalid file type. Please select a PDF file.');
      }
      throw new Error(uploadJson.message || 'Failed to start PDF conversion.');
    }

    jobId = uploadJson.data.jobId;
    const statusUrl = uploadJson.data.statusUrl || `/api/v1/documents/jobs/${jobId}`;

    // Notify upload complete
    if (onProgress) {
      onProgress({ stage: 'uploaded', message: 'File uploaded, conversion starting...' });
    }

    // Step 2: Poll job status
    const result = await pollConversionJob(jobId, statusUrl, onProgress);

    // Step 3: Download converted file
    if (onProgress) {
      onProgress({ stage: 'downloading', message: 'Downloading converted document...' });
    }

    const downloadUrl = `${BACKEND_URL}${result.downloadUrl}`;

    // Save to local storage
    const exportDir = `${FileSystem.documentDirectory}formfit_exports/`;
    await ensureDirectoryExists(exportDir);
    const safeOutName = (result.outputFileName || `converted_${Date.now()}.docx`).replace(/[^\w.-]+/g, '_');
    const localUri = `${exportDir}${safeOutName}`;

    // Download directly to file
    const downloadResult = await FileSystem.downloadAsync(downloadUrl, localUri);
    if (downloadResult.status && downloadResult.status >= 400) {
      throw new Error('Converted document could not be downloaded from server.');
    }

    if (onProgress) {
      onProgress({ stage: 'complete', message: 'Conversion complete!' });
    }

    return {
      uri: downloadResult.uri,
      fileName: result.outputFileName || safeOutName,
      sizeBytes: result.outputSizeBytes,
      sizeFormatted: result.outputSizeFormatted,
      conversionTimeMs: result.conversionTimeMs,
      originalFileName: result.originalFileName,
    };

  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Conversion timed out. Please check your network connection.');
    }
    throw err;
  }
};

/**
 * 6. DOCX to PDF Document Conversion (Async with Job Polling)
 * POST /api/v1/documents/docx-to-pdf
 * GET /api/v1/documents/jobs/:jobId
 * GET /api/v1/documents/download/:jobId
 */
export const convertDocxToPdfApi = async ({
  fileUri,
  fileName = 'document.docx',
  onProgress = null
}) => {
  if (!fileUri) {
    throw new Error('File URI is required.');
  }

  let jobId;
  const isLegacyDoc = (fileName || '').toLowerCase().endsWith('.doc');
  const wordMime = isLegacyDoc
    ? 'application/msword'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  try {
    const entitlementHeaders = await getEntitlementHeaders();
    const { ok, status, json: uploadJson } = await uploadDocumentMultipart({
      endpoint: API_ENDPOINTS.DOCX_TO_PDF,
      fileUri,
      fileName,
      mimeType: wordMime,
      defaultExt: isLegacyDoc ? '.doc' : '.docx',
      headers: entitlementHeaders,
    });

    if (!ok) {
      if (status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      }
      if (uploadJson.code === 'FILE_TOO_LARGE') {
        throw new Error(uploadJson.message || 'File size exceeds limit (25MB free, 100MB premium).');
      }
      if (uploadJson.code === 'INVALID_FILE_TYPE' || uploadJson.code === 'INVALID_MIME_TYPE') {
        throw new Error(uploadJson.message || 'Invalid file type. Please select a DOCX file.');
      }
      throw new Error(uploadJson.message || 'Failed to start DOCX conversion.');
    }

    jobId = uploadJson.data.jobId;
    const statusUrl = uploadJson.data.statusUrl || `/api/v1/documents/jobs/${jobId}`;

    // Notify upload complete
    if (onProgress) {
      onProgress({ stage: 'uploaded', message: 'File uploaded, conversion starting...' });
    }

    // Step 2: Poll job status
    const result = await pollConversionJob(jobId, statusUrl, onProgress);

    // Download converted file
    if (onProgress) {
      onProgress({ stage: 'downloading', message: 'Downloading converted PDF...' });
    }

    const downloadUrl = `${BACKEND_URL}${result.downloadUrl}`;
    
    // Save to local storage
    const exportDir = `${FileSystem.documentDirectory}formfit_exports/`;
    await ensureDirectoryExists(exportDir);
    const safeOutName = (result.outputFileName || `converted_${Date.now()}.pdf`).replace(/[^\w.-]+/g, '_');
    const localUri = `${exportDir}${safeOutName}`;

    // Download directly to file
    const downloadResult = await FileSystem.downloadAsync(downloadUrl, localUri);
    if (downloadResult.status && downloadResult.status >= 400) {
      throw new Error('Converted document could not be downloaded from server.');
    }

    if (onProgress) {
      onProgress({ stage: 'complete', message: 'Conversion complete!' });
    }

    return {
      uri: downloadResult.uri,
      fileName: result.outputFileName || safeOutName,
      sizeBytes: result.outputSizeBytes,
      sizeFormatted: result.outputSizeFormatted,
      conversionTimeMs: result.conversionTimeMs,
      originalFileName: result.originalFileName,
    };

  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Conversion timed out. Please check your network connection.');
    }
    throw err;
  }
};

/**
 * Poll conversion job status until completed or failed
 */
const pollConversionJob = async (jobId, statusUrl, onProgress = null) => {
  const maxAttempts = 60; // 60 attempts * 2 seconds = 2 minutes max
  let attempts = 0;

  const deadline = Date.now()+120000;
  while (attempts < maxAttempts && Date.now()<deadline) {
    attempts++;

    try {
      const statusRes = await fetchWithTimeout(`${BACKEND_URL}${statusUrl}`, {
        headers: { 'Accept': 'application/json' },
      }, Math.min(10000,deadline-Date.now()));

      const statusJson = await statusRes.json();

      if (!statusRes.ok) {
        if (statusRes.status === 404) {
          const fatal = new Error('Conversion job not found. It may have expired.');
          fatal.isFatalConversionError = true;
          throw fatal;
        }
        throw new Error(statusJson.message || 'Failed to check conversion status.');
      }

      const { data } = statusJson;

      // Update progress
      if (onProgress) {
        onProgress({
          stage: data.status,
          message: getStatusMessage(data.status, attempts),
          jobId: data.jobId,
          status: data.status,
        });
      }

      // Check job status
      if (data.status === 'completed') {
        return data; // Return full job data including downloadUrl
      }

      if (data.status === 'failed') {
        const fatal = new Error(data.errorMessage || 'Document conversion failed.');
        fatal.isFatalConversionError = true;
        throw fatal;
      }

      // Wait 2 seconds before next poll
      await new Promise(resolve => setTimeout(resolve, 2000));

    } catch (err) {
      if (err.isFatalConversionError) {
        throw err;
      }
      // If network error, retry
      if (attempts >= maxAttempts) {
        throw new Error('Conversion is taking too long. Please try again later.');
      }
      // On other fatal errors, throw immediately
      if (err.message.includes('expired') || err.message.includes('failed')) {
        throw err;
      }
      // For transient network errors, continue polling
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  throw new Error('Conversion timeout exceeded (2 minutes). Please try again with a smaller file.');
};

/**
 * Get user-friendly status message
 */
const getStatusMessage = (status, attempts) => {
  if (status === 'pending') {
    return 'Waiting for conversion to start...';
  }
  if (status === 'processing') {
    if (attempts < 5) {
      return 'Converting document... (this may take 10-30 seconds)';
    } else if (attempts < 15) {
      return 'Still converting... (large documents take longer)';
    } else {
      return 'Almost done... (finalizing conversion)';
    }
  }
  return 'Processing...';
};

/**
 * 7. Get Document Conversion Limitations
 * GET /api/v1/documents/limitations
 */
export const getConversionLimitations = async () => {
  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/v1/documents/limitations`,
      {},
      5000
    );

    const json = await res.json();

    if (!res.ok) {
      throw new Error('Failed to fetch conversion limitations.');
    }

    return json.data;
  } catch (err) {
    // Return default limitations if network fails
    return {
      maxFileSizeMB: 25,
      maxPages: 50,
      limitations: [
        'Text-based PDFs only (no OCR for scanned documents)',
        'Complex layouts may be simplified',
        'Images and graphics not extracted',
        'Tables may need manual adjustment'
      ],
      bestFor: [
        'Simple text documents (resumes, reports)',
        'PDFs created from Word or Google Docs',
        'Text-heavy documents'
      ],
      notSuitableFor: [
        'Scanned documents or photos',
        'Complex multi-column layouts',
        'Password-protected PDFs'
      ]
    };
  }
};
