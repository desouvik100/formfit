/**
 * FormFit Frontend Analytics & Crash Telemetry Client
 * Fire-and-forget reporting to /api/v1/analytics/event; never blocks offline tools.
 */

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { API_ENDPOINTS } from '../config/api';

let errorHookInstalled = false;

const getAppVersion = () => Constants.expoConfig?.version || '1.0.0';

export const sendAnalyticsEvent = async ({
  category,
  action,
  tool,
  label,
  isPremium = false,
  metadata = {},
}) => {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    await fetch(API_ENDPOINTS.ANALYTICS_EVENT, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category,
        action,
        tool,
        label: label ? String(label).slice(0, 160) : undefined,
        platform: Platform.OS || 'unknown',
        appVersion: getAppVersion(),
        isPremium: Boolean(isPremium),
        metadata,
      }),
    });

    clearTimeout(timer);
  } catch {
    // Non-blocking: offline studio tools must continue unaffected
  }
};

export const trackConversion = (tool, metadata = {}, isPremium = false) =>
  sendAnalyticsEvent({
    category: 'conversion',
    action: `${tool}_completed`,
    tool,
    isPremium,
    metadata,
  });

export const trackAdEvent = (action, adType = 'banner', metadata = {}) =>
  sendAnalyticsEvent({
    category: 'ad',
    action,
    tool: adType,
    isPremium: false,
    metadata,
  });

export const reportClientError = (error, context = 'global') =>
  sendAnalyticsEvent({
    category: 'error',
    action: `client_${context}`,
    label: error?.message || String(error || 'Unknown error'),
    metadata: {
      name: error?.name || 'Error',
      stack: typeof error?.stack === 'string' ? error.stack.slice(0, 600) : undefined,
    },
  });

export const installGlobalErrorReporter = () => {
  if (errorHookInstalled) return;
  errorHookInstalled = true;

  try {
    const ErrorUtilsRef = globalThis?.ErrorUtils;
    if (ErrorUtilsRef && typeof ErrorUtilsRef.getGlobalHandler === 'function') {
      const previousHandler = ErrorUtilsRef.getGlobalHandler();
      ErrorUtilsRef.setGlobalHandler((error, isFatal) => {
        reportClientError(error, isFatal ? 'fatal_js_error' : 'js_error');
        if (typeof previousHandler === 'function') {
          previousHandler(error, isFatal);
        }
      });
    }
  } catch {
    // Fail quietly on environments without RN ErrorUtils
  }
};
