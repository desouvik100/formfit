export function usableEntitlement(item, now = Date.now()) {
  if (!item?.isPremium || item.simulated || !item.purchaseToken) return false;
  if (item.productType === 'subs' && !(Date.parse(item.expiresAt) > now)) return false;
  return (
    ['inapp', 'subs'].includes(item.productType) &&
    item.verifiedAt <= now &&
    now - item.verifiedAt < 86400000
  );
}
export function validatePlayResponse(result, id, type) {
  const item = result?.data;
  if (
    !result?.success ||
    item?.verified !== true ||
    item.isActive !== true ||
    item.productId !== id ||
    item.productType !== type ||
    (type === 'subs' && !(Date.parse(item.expiresAt) > Date.now()))
  ) {
    throw new Error('Google Play purchase could not be verified as active.');
  }
  return item.expiresAt || null;
}
