/**
 * Premium verification validation schemas using Zod
 */

import { z } from 'zod';
import { config } from '../config/environment.js';

const PACKAGE_NAME_REGEX = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i;

/**
 * Purchase verification request schema
 */
export const verifyPurchaseSchema = z.object({
  purchaseToken: z.string()
    .trim()
    .min(10, 'Purchase token must be at least 10 characters')
    .max(500, 'Purchase token is too long'),

  productId: z.string()
    .trim()
    .min(3, 'Product ID must be at least 3 characters')
    .max(100, 'Product ID is too long')
    .regex(/^[a-z0-9_.-]+$/i, 'Product ID contains invalid characters'),

  packageName: z.string()
    .trim()
    .superRefine((val, ctx) => {
      if (!PACKAGE_NAME_REGEX.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Invalid package name format'
        });
        return;
      }

      if (config.googlePlay.packageName && val !== config.googlePlay.packageName) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Package name does not match configured application'
        });
      }
    }),

  productType: z.enum(['inapp', 'subs']).optional()
});

/**
 * Product ID validation
 */
export const productIdSchema = z.string()
  .trim()
  .min(3)
  .max(100)
  .regex(/^[a-z0-9_.-]+$/i);

export default {
  verifyPurchaseSchema,
  productIdSchema
};
