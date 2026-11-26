/**
 * Premium verification routes
 */

import express from 'express';
import { verifyPremiumPurchase } from '../controllers/premiumController.js';
import { validateBody } from '../middleware/requestValidator.js';
import { verifyPurchaseSchema } from '../validators/premiumValidators.js';
import { premiumRateLimiter } from '../middleware/security.js';

const router = express.Router();

/**
 * POST /api/v1/premium/verify
 * Verify Google Play purchase
 * 
 * Rate limit: 10 requests per minute per IP
 * Request body: { purchaseToken, productId, packageName }
 */
router.post(
  '/premium/verify',
  premiumRateLimiter,
  validateBody(verifyPurchaseSchema),
  verifyPremiumPurchase
);

export default router;
