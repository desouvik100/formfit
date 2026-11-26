/**
 * Application-wide constants
 */

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503
};

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  DATABASE_ERROR: 'DATABASE_ERROR',
  EXTERNAL_API_ERROR: 'EXTERNAL_API_ERROR',
  INVALID_PURCHASE: 'INVALID_PURCHASE',
  MAINTENANCE_MODE: 'MAINTENANCE_MODE',
  NOT_FOUND: 'NOT_FOUND',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  DUPLICATE_VERIFICATION: 'DUPLICATE_VERIFICATION',
  FEATURE_DISABLED: 'FEATURE_DISABLED'
};

export const FEEDBACK_CATEGORIES = [
  'bug',
  'feature',
  'general',
  'support'
];

export const SUPPORTED_IMAGE_FORMATS = [
  'jpg',
  'jpeg',
  'png',
  'webp'
];

export const SUPPORTED_DOCUMENT_FORMATS = [
  'pdf',
  'docx'
];

export const GOOGLE_PLAY_PURCHASE_STATES = {
  PURCHASED: 0,
  CANCELED: 1,
  PENDING: 2
};

export const FREE_TIER_LIMITS = {
  maxImageSizeMB: 10,
  maxPdfSizeMB: 25,
  dailyOperations: 50,
  documentConversionsPerHour: 3,
  documentMaxSizeMB: 25
};

export const PREMIUM_TIER_LIMITS = {
  maxImageSizeMB: 50,
  maxPdfSizeMB: 100,
  dailyOperations: -1, // Unlimited
  documentConversionsPerHour: 10,
  documentMaxSizeMB: 100
};

export const CACHE_TTL = {
  CONFIG: 300, // 5 minutes in seconds
  PURCHASE_VERIFICATION: 86400 // 24 hours in seconds
};

export const TTL_PERIODS = {
  FEEDBACK_RETENTION_DAYS: 90,
  PURCHASE_VERIFICATION_DAYS: 30
};
