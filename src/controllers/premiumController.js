/**
 * Premium verification controller
 * Handles HTTP requests for purchase verification
 */

import { verifyPurchase } from '../services/premiumService.js';
import { formatSuccess } from '../utils/responseFormatter.js';
import { HTTP_STATUS } from '../utils/constants.js';
import { logger } from '../config/logger.js';

/**
 * Handle purchase verification request
 * POST /api/v1/premium/verify
 */
export const verifyPremiumPurchase = async (req, res, next) => {
  try {
    const verificationData = req.validatedBody;

    logger.info({
      productId: verificationData.productId,
      packageName: verificationData.packageName,
      productType: verificationData.productType
    }, 'Processing purchase verification');

    const result = await verifyPurchase(verificationData);

    return formatSuccess(
      res,
      HTTP_STATUS.OK,
      result.cached
        ? 'Purchase already verified (cached result)'
        : 'Purchase verified successfully',
      {
        verified: result.verified,
        productId: result.productId,
        productType: result.productType,
        purchaseDate: result.purchaseDate,
        isActive: result.isActive,
        expiresAt: result.expiresAt,
        ...(result.cached && { cached: true })
      }
    );
  } catch (error) {
    next(error);
  }
};

export default {
  verifyPremiumPurchase
};
