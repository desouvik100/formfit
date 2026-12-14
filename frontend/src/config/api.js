// No default host for user documents or purchase tokens.
const origin = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
export const BACKEND_URL = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) ||
  (__DEV__ && /^http:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)) ? origin : '';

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
