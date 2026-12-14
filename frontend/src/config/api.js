/**
 * FormFit API Configuration
 * Per FRONTEND_INTEGRATION.md
 */

import { Platform } from 'react-native';

// For Real Phone on same WiFi:
export const REAL_DEVICE_URL = 'http://192.168.2.78:3008';

// For Android Emulator (10.0.2.2 connects to host):
export const EMULATOR_URL = 'http://10.0.2.2:3008';

// Default to Real Device WiFi IP for physical phone testing
export const BACKEND_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (__DEV__ ? REAL_DEVICE_URL : 'https://api.formfit.com');

export const API_ENDPOINTS = {
  HEALTH: `${BACKEND_URL}/api/v1/health`,
  CONFIG: `${BACKEND_URL}/api/v1/config`,
  FEEDBACK: `${BACKEND_URL}/api/v1/feedback`,
  PREMIUM_VERIFY: `${BACKEND_URL}/api/v1/premium/verify`,
  PDF_TO_DOCX: `${BACKEND_URL}/api/v1/documents/pdf-to-docx`,
  DOCX_TO_PDF: `${BACKEND_URL}/api/v1/documents/docx-to-pdf`,
  DOCUMENT_JOB_STATUS: (jobId) => `${BACKEND_URL}/api/v1/documents/jobs/${jobId}`,
  DOCUMENT_DOWNLOAD: (jobId) => `${BACKEND_URL}/api/v1/documents/download/${jobId}`,
  DOCUMENT_LIMITATIONS: `${BACKEND_URL}/api/v1/documents/limitations`,
  ANALYTICS_EVENT: `${BACKEND_URL}/api/v1/analytics/event`,
};
