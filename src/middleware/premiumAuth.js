/**
 * Premium Entitlement Middleware
 * Resolves verified Google Play purchase tokens from request headers (never trusts plain flags)
 */

import { checkEntitlement } from '../services/premiumService.js';

export const resolvePremiumEntitlement = async (req, res, next) => {
  const purchaseToken = req.headers['x-purchase-token'];
  const productId = req.headers['x-product-id'];

  if (!purchaseToken) {
    req.user = { isPremium: false };
    return next();
  }

  const entitlement = await checkEntitlement(purchaseToken, productId);
  req.user = {
    isPremium: !!entitlement.isPremium,
    productId: entitlement.productId || null
  };

  return next();
};

export default resolvePremiumEntitlement;
