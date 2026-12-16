import { trackAdEvent } from './analyticsService';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAdUnitId } from '../config/adConfig';

let sdk;
if (Platform.OS === 'android' && Constants.executionEnvironment !== 'storeClient') {
  try { sdk = require('react-native-google-mobile-ads'); } catch {}
}

const passKey = '@docsahayak_banner_pass_v1';
const listeners = new Set();
let passUntil = 0;
let expiry;
let active = false;
let ready = false;
let busy = false;
let privacyRequired = false;
let sessionDpi = false;
let initializing;
let generation = 0;

export function subscribeAdState(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function notify() {
  for (const listener of listeners) listener();
}
function updatePass(until) {
  clearTimeout(expiry);
  const remaining = until - Date.now();
  passUntil = remaining > 0 && remaining <= 3600000 ? until : 0;
  if (passUntil) expiry = setTimeout(() => updatePass(0), remaining);
  notify();
}

export const getTempAdFreeRemainingMinutes = () => Math.max(0, Math.ceil((passUntil - Date.now()) / 60000));
export const hasSessionFeatureUnlock = key => key === 'dpi_600' && (sessionDpi || passUntil > Date.now());
export const needsPrivacyOptions = () => privacyRequired;
export const hasRewardedAds = () => active && ready && !!getAdUnitId('rewarded');
export function canOfferToolAd(path, isPremium, isLoading) {
  return !isPremium && !isLoading && hasRewardedAds() && !getTempAdFreeRemainingMinutes()
    && (path === '/photo' || path === '/pdf' || (path.startsWith('/studio/')
      && path !== '/studio/pdf-viewer' && path !== '/studio/toolbox'));
}
export const getBanner = (compact = false) => active && ready && !getTempAdFreeRemainingMinutes()
  ? { Component: sdk.BannerAd, size: compact ? sdk.BannerAdSize.BANNER : sdk.BannerAdSize.ANCHORED_ADAPTIVE_BANNER, id: getAdUnitId('banner') }
  : null;

async function configure(privacy = false) {
  ready = false;
  notify();
  try {
    if (privacy) await sdk.AdsConsent.showPrivacyOptionsForm();
    else await sdk.AdsConsent.gatherConsent();
    const info = await sdk.AdsConsent.getConsentInfo();
    privacyRequired = info.privacyOptionsRequirementStatus === sdk.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
    if (info.canRequestAds && active) {
      await sdk.default().initialize();
      ready = true;
    }
    return true;
  } catch {
    return false;
  } finally {
    notify();
  }
}

export async function setFreeTier(enabled) {
  active = enabled;
  generation++;
  notify();
  if (!enabled || !sdk || !getAdUnitId('banner')) return;
  if (!initializing) {
    initializing = (async () => {
      try { updatePass(Number(await AsyncStorage.getItem(passKey))); } catch {}
      await configure();
    })().finally(() => { initializing = null; });
  }
  await initializing;
}

export async function openAdPrivacy() {
  if (busy || initializing || !sdk) return false;
  generation++;
  initializing = configure(true).finally(() => { initializing = null; });
  return initializing;
}

// Load only after a deliberate tap. A close, timeout or load failure earns nothing.
export async function showRewardedAd(signal) {
  if (signal?.aborted || !hasRewardedAds() || getTempAdFreeRemainingMinutes() || busy) return { unavailable: true };
  busy = true;
  const start = generation;
  try {
    const ad = sdk.RewardedAd.createForAdRequest(getAdUnitId('rewarded'));
    return await new Promise(resolve => {
      let earned = false;
      let finished = false;
      const off = [];
      const finish = result => {
        if (finished) return;
        finished = true;
        signal?.removeEventListener('abort', cancel);
        clearTimeout(timer);
        off.splice(0).forEach(unsubscribe => unsubscribe());
        resolve(result);
      };
      const fail = () => finish({ unavailable: true });
      const cancel = () => finish({ cancelled: true });
      const timer = setTimeout(fail, 12000);
      signal?.addEventListener('abort', cancel);
      try {
        off.push(ad.addAdEventListener(sdk.AdEventType.ERROR, fail));
        off.push(ad.addAdEventListener(sdk.AdEventType.CLOSED, () => finish({ rewarded: earned })));
        off.push(ad.addAdEventListener(sdk.RewardedAdEventType.EARNED_REWARD, () => {
          if (finished || earned) return;
          earned = true;
          trackAdEvent('video_completed','rewarded');
          sessionDpi = true;
          updatePass(Date.now() + 3600000);
          AsyncStorage.setItem(passKey, String(passUntil)).catch(() => {});
        }));
        off.push(ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, async () => {
          clearTimeout(timer);
          if (finished || signal?.aborted || AppState.currentState === 'background') return cancel();
          if (start !== generation || !hasRewardedAds() || getTempAdFreeRemainingMinutes()) return fail();
          // Once presented, let the SDK report a legitimately earned reward even on blur.
          signal?.removeEventListener('abort', cancel);
          try { await ad.show(); } catch { fail(); }
        }));
        ad.load();
      } catch { fail(); }
    });
  } catch {
    return { unavailable: true };
  } finally {
    busy = false;
  }
}
