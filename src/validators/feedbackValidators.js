import { z } from 'zod';
import { FEEDBACK_CATEGORIES } from '../utils/constants.js';

const deviceInfoSchema = z.object({
  platform: z.string().trim().toLowerCase().optional(),
  osVersion: z.string().trim().max(50).optional(),
  deviceModel: z.string().trim().max(100).optional()
}).optional();

export const createFeedbackSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES, {
    errorMap: () => ({ 
      message: `Category must be one of: ${FEEDBACK_CATEGORIES.join(', ')}` 
    })
  }),
  message: z.string()
    .trim()
    .min(10, 'Message must be at least 10 characters')
    .max(2000, 'Message must not exceed 2000 characters')
    .refine(
      (val) => !/<script|<iframe|javascript:/i.test(val),
      'Message contains potentially unsafe content'
    ),
  appVersion: z.string()
    .trim()
    .max(20)
    .regex(/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/, 'Invalid version format')
    .optional(),
  deviceInfo: deviceInfoSchema
});

export default {
  createFeedbackSchema
};
