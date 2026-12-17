import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usableEntitlement, validatePlayResponse } from '../utils/entitlements';
import { BACKEND_URL } from '../config/api';
import { verifyPremiumPurchase } from '../services/api';
import { PRODUCT_IDS, hasNativeBilling, fetchStoreCatalog, launchPlayPurchase,
  queryOwnedPlayPurchases } from '../services/billingService';

const key = '@docsahayak_premium_status';
const canVerify = hasNativeBilling && BACKEND_URL.startsWith('https://');
const checkout = canVerify && process.env.EXPO_PUBLIC_PLAY_CHECKOUT === 'true';
const PremiumContext = createContext(null);
const labels = {
  [PRODUCT_IDS.MONTHLY]: 'Monthly',
  [PRODUCT_IDS.YEARLY]: 'Yearly',
  [PRODUCT_IDS.LIFETIME]: 'Lifetime',
};

export function PremiumProvider({ children }) {
  const [member, setMember] = useState(null);
  const [isLoading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState([]);
  const [status, setStatus] = useState('checking');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const checked = useRef(0);
  const current = useRef(null);
  const invalidate = useCallback(async token => {
    if (!current.current || token !== current.current.purchaseToken) return;
    current.current = null;
    setMember(null);
    await AsyncStorage.removeItem(key);
  }, []);
  const refreshCatalog = useCallback(async () => {
    if (checkout) setCatalog((await fetchStoreCatalog()).filter(p => p.fromStore));
  }, []);

  const verify = useCallback(async ({ productId, purchaseToken }) => {
    const productType = productId === PRODUCT_IDS.LIFETIME ? 'inapp' : 'subs';
    let result;
    try { result = await verifyPremiumPurchase({ purchaseToken, productId, productType }); }
    catch (error) {
      if (error.revoked) await invalidate(purchaseToken);
      throw error;
    }
    const expiresAt = validatePlayResponse(result, productId, productType);
    const data = { isPremium: true, verifiedAt: Date.now(), purchaseToken, productType, productId, expiresAt };
    await AsyncStorage.setItem(key, JSON.stringify(data));
    current.current = data;
    setMember(data);
  }, [invalidate]);

  const restorePurchases = useCallback(async () => {
    if (!canVerify || lock.current) return 'unavailable';
    lock.current = true;
    setBusy(true);
    checked.current = Date.now();
    try {
      const owned = await queryOwnedPlayPurchases();
      // Play may omit a refunded token. Ask the server before revoking cached
      // offline access. A temporary Play outage must not erase a paid plan.
      const cached = current.current;
      if (cached && !owned.some(p => p.purchaseToken === cached.purchaseToken)) {
        try { await verify(cached); setStatus('restored'); return 'restored'; }
        catch { if (current.current) { setStatus('unverified'); return 'unverified'; } }
      }
      const completed = owned.filter(p => p.purchaseState === 'purchased' && p.purchaseToken);
      completed.sort((a, b) => Number(b.productId === PRODUCT_IDS.LIFETIME) - Number(a.productId === PRODUCT_IDS.LIFETIME));
      for (const item of completed) {
        try { await verify(item); setStatus('restored'); return 'restored'; }
        catch { /* Another purchase may still be valid. */ }
      }
      const state = completed.length ? 'unverified' : owned.length ? 'pending' : 'empty';
      setStatus(state);
      return state;
    } catch { setStatus('unavailable'); return 'unavailable'; }
    finally { lock.current = false; setBusy(false); }
  }, [verify]);

  async function purchasePlan(plan) {
    if (lock.current || status !== 'empty' || !checkout || !catalog.includes(plan) || usableEntitlement(member)) return;
    lock.current = true;
    setBusy(true);
    try {
      let purchase;
      try { purchase = await launchPlayPurchase(plan); }
      catch (error) {
        if (error.message !== 'Purchase cancelled.') setStatus('unavailable');
        throw error;
      }
      try { await verify(purchase); }
      catch { setStatus('unverified'); throw new Error('Payment needs verification. Use Restore purchases before trying to pay again.'); }
      setStatus('restored');
      return true;
    } finally { lock.current = false; setBusy(false); }
  }

  useEffect(() => {
    let active = true;
    async function init() {
      let data;
      try { data = JSON.parse(await AsyncStorage.getItem(key)); } catch {}
      if (!active) return;
      if (usableEntitlement(data) && Object.prototype.hasOwnProperty.call(labels, data.productId)) {
        current.current = data;
        setMember(data);
      }
      setLoading(false);
      // Recover completed purchases even after reinstall or an interrupted checkout.
      if (canVerify) {
        await restorePurchases();
        if (active) await refreshCatalog();
      }
    }
    init();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active' && canVerify && Date.now() - checked.current > 60000) restorePurchases();
    });
    return () => { active = false; listener.remove(); };
  }, [restorePurchases, refreshCatalog]);

  useEffect(() => {
    if (!member) return;
    const until = Math.min(member.verifiedAt + 86400000, Date.parse(member.expiresAt) || Infinity);
    const timer = setTimeout(() => {
      if (current.current !== member) return;
      setMember(null);
      restorePurchases();
    }, Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [member, restorePurchases]);

  useEffect(() => {
    if (!canVerify) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && (current.current || status === 'pending' || status === 'unverified')) {
        restorePurchases();
      }
    }, 15 * 60 * 1000);
    return () => clearInterval(timer);
  }, [status, restorePurchases]);

  return <PremiumContext.Provider value={{
    status, isPremium: usableEntitlement(member), isLoading, busy, catalog, canVerify, checkout,
    planLabel: labels[member?.productId], expiresAt: member?.expiresAt, productType: member?.productType,
    purchasePlan, restorePurchases, refreshCatalog,
  }}>{children}</PremiumContext.Provider>;
}

export const usePremium = () => useContext(PremiumContext);
