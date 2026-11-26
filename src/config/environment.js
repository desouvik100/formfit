/**
 * Environment variable validation and configuration
 */

import dotenv from 'dotenv';
import { z } from 'zod';

// Load environment variables
dotenv.config();

// Define environment variable schema
const envSchema = z.object({
  // Server
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().transform(Number).pipe(z.number().int().positive()).default('3000'),
  API_VERSION: z.string().default('v1'),

  // Database
  MONGODB_URI: z.string().optional(),

  // Security
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  // Rate Limiting
  API_RATE_LIMIT_WINDOW_MS: z.string().transform(Number).pipe(z.number().int().positive()).default('60000'),
  API_RATE_LIMIT_MAX: z.string().transform(Number).pipe(z.number().int().positive()).default('100'),
  FEEDBACK_RATE_LIMIT_MAX: z.string().transform(Number).pipe(z.number().int().positive()).default('5'),
  FEEDBACK_RATE_LIMIT_WINDOW_MS: z.string().transform(Number).pipe(z.number().int().positive()).default('3600000'),
  PREMIUM_RATE_LIMIT_MAX: z.string().transform(Number).pipe(z.number().int().positive()).default('10'),
  PREMIUM_RATE_LIMIT_WINDOW_MS: z.string().transform(Number).pipe(z.number().int().positive()).default('60000'),

  // Google Play
  GOOGLE_PLAY_PACKAGE_NAME: z.string().optional(),
  GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL: z.string().email().optional().or(z.literal('')),
  GOOGLE_PLAY_PRIVATE_KEY: z.string().optional(),

  // AdMob
  ADMOB_ENABLED: z.string().transform(val => val !== 'false').default('true'),
  ADMOB_ANDROID_BANNER_ID: z.string().optional(),
  ADMOB_ANDROID_INTERSTITIAL_ID: z.string().optional(),
  ADMOB_ANDROID_REWARDED_ID: z.string().optional(),

  // Feature Flags
  FEEDBACK_ENABLED: z.string().transform(val => val === 'true').default('true'),
  PREMIUM_VERIFICATION_ENABLED: z.string().transform(val => val === 'true').default('true'),
  MAINTENANCE_MODE: z.string().transform(val => val === 'true').default('false'),

  // Logging (includes 'silent' for Jest tests)
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  // Application
  APP_NAME: z.string().default('FormFit API'),
  MIN_APP_VERSION: z.string().default('1.0.0'),
  LATEST_APP_VERSION: z.string().default('1.0.0'),
  PRIVACY_POLICY_URL: z.string().url().optional().or(z.literal('')),
  TERMS_URL: z.string().url().optional().or(z.literal(''))
});

// Validate environment variables
let env;

try {
  env = envSchema.parse(process.env);
} catch (error) {
  console.error('❌ Environment variable validation failed:');
  if (error instanceof z.ZodError) {
    error.errors.forEach(err => {
      console.error(`  - ${err.path.join('.')}: ${err.message}`);
    });
  }
  process.exit(1);
}

// Export validated environment with dynamic getters where tests or runtime may override flags
export const config = {
  env: env.NODE_ENV,
  port: env.PORT,
  apiVersion: env.API_VERSION,

  database: {
    get uri() {
      return process.env.MONGODB_URI || env.MONGODB_URI;
    },
    get isConfigured() {
      return !!(process.env.MONGODB_URI || env.MONGODB_URI);
    }
  },

  cors: {
    origins: env.CORS_ORIGINS.split(',').map(origin => origin.trim())
  },

  rateLimits: {
    api: {
      windowMs: env.API_RATE_LIMIT_WINDOW_MS,
      max: env.API_RATE_LIMIT_MAX
    },
    feedback: {
      windowMs: env.FEEDBACK_RATE_LIMIT_WINDOW_MS,
      max: env.FEEDBACK_RATE_LIMIT_MAX
    },
    premium: {
      windowMs: env.PREMIUM_RATE_LIMIT_WINDOW_MS,
      max: env.PREMIUM_RATE_LIMIT_MAX
    }
  },

  googlePlay: {
    get packageName() {
      return process.env.GOOGLE_PLAY_PACKAGE_NAME || env.GOOGLE_PLAY_PACKAGE_NAME || 'com.formfit.app';
    },
    get serviceAccountEmail() {
      return process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL ?? env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL;
    },
    get privateKey() {
      return process.env.GOOGLE_PLAY_PRIVATE_KEY ?? env.GOOGLE_PLAY_PRIVATE_KEY;
    },
    get isConfigured() {
      const email = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL ?? env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL;
      const key = process.env.GOOGLE_PLAY_PRIVATE_KEY ?? env.GOOGLE_PLAY_PRIVATE_KEY;
      return !!(email && key);
    }
  },

  admob: {
    enabled: env.ADMOB_ENABLED,
    bannerId: env.ADMOB_ANDROID_BANNER_ID || '',
    interstitialId: env.ADMOB_ANDROID_INTERSTITIAL_ID || '',
    rewardedId: env.ADMOB_ANDROID_REWARDED_ID || ''
  },

  features: {
    get feedbackEnabled() {
      return process.env.FEEDBACK_ENABLED !== undefined
        ? process.env.FEEDBACK_ENABLED === 'true'
        : env.FEEDBACK_ENABLED;
    },
    get premiumVerificationEnabled() {
      return process.env.PREMIUM_VERIFICATION_ENABLED !== undefined
        ? process.env.PREMIUM_VERIFICATION_ENABLED === 'true'
        : env.PREMIUM_VERIFICATION_ENABLED;
    },
    get maintenanceMode() {
      return process.env.MAINTENANCE_MODE !== undefined
        ? process.env.MAINTENANCE_MODE === 'true'
        : env.MAINTENANCE_MODE;
    }
  },

  logging: {
    level: env.LOG_LEVEL
  },

  app: {
    name: env.APP_NAME,
    minVersion: env.MIN_APP_VERSION,
    latestVersion: env.LATEST_APP_VERSION,
    privacyPolicyUrl: env.PRIVACY_POLICY_URL || 'https://formfit.app/privacy',
    termsUrl: env.TERMS_URL || 'https://formfit.app/terms'
  },

  isDevelopment: env.NODE_ENV === 'development',
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test'
};

export default config;

