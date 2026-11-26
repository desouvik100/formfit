/**
 * Response formatter utility tests
 */

import { describe, test, expect, jest } from '@jest/globals';
import {
  formatSuccess,
  formatError,
  formatValidationError,
  formatRateLimitError
} from '../../../src/utils/responseFormatter.js';

describe('Response Formatter Utilities', () => {
  describe('formatSuccess', () => {
    let mockRes;

    beforeEach(() => {
      mockRes = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis()
      };
    });

    test('should format success response with data', () => {
      const data = { userId: 123, name: 'Test' };
      formatSuccess(mockRes, 200, 'Success message', data);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message: 'Success message',
        data
      });
    });

    test('should format success response without data', () => {
      formatSuccess(mockRes, 200, 'Success', null);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message: 'Success'
      });
    });

    test('should use custom status code', () => {
      formatSuccess(mockRes, 201, 'Created', {});

      expect(mockRes.status).toHaveBeenCalledWith(201);
    });

    test('should use default status code 200', () => {
      formatSuccess(mockRes, undefined, 'OK', {});

      expect(mockRes.status).toHaveBeenCalledWith(200);
    });
  });

  describe('formatError', () => {
    let mockRes;

    beforeEach(() => {
      mockRes = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis()
      };
      process.env.NODE_ENV = 'production';
    });

    test('should format error response', () => {
      formatError(mockRes, 400, 'Error message', 'ERROR_CODE');

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Error message',
        code: 'ERROR_CODE'
      });
    });

    test('should not include details in production', () => {
      process.env.NODE_ENV = 'production';

      formatError(mockRes, 500, 'Error', 'CODE', { stack: 'trace' });

      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.details).toBeUndefined();
    });

    test('should include details in development', () => {
      process.env.NODE_ENV = 'development';

      const details = { field: 'email', reason: 'invalid' };
      formatError(mockRes, 400, 'Error', 'CODE', details);

      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.details).toEqual(details);
    });

    test('should use default status code 500', () => {
      formatError(mockRes, undefined, 'Error', 'CODE');

      expect(mockRes.status).toHaveBeenCalledWith(500);
    });
  });

  describe('formatValidationError', () => {
    let mockRes;

    beforeEach(() => {
      mockRes = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis()
      };
    });

    test('should format Zod validation error', () => {
      const zodError = {
        errors: [
          { path: ['email'], message: 'Invalid email' },
          { path: ['password'], message: 'Too short' }
        ]
      };

      formatValidationError(mockRes, zodError);

      expect(mockRes.status).toHaveBeenCalledWith(400);

      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.success).toBe(false);
      expect(callArg.code).toBe('VALIDATION_ERROR');
      expect(callArg.errors).toHaveLength(2);
      expect(callArg.errors[0].field).toBe('email');
      expect(callArg.errors[0].message).toBe('Invalid email');
    });

    test('should handle nested path arrays', () => {
      const zodError = {
        errors: [
          { path: ['user', 'profile', 'age'], message: 'Must be number' }
        ]
      };

      formatValidationError(mockRes, zodError);

      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.errors[0].field).toBe('user.profile.age');
    });
  });

  describe('formatRateLimitError', () => {
    let mockRes;

    beforeEach(() => {
      mockRes = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis()
      };
    });

    test('should format rate limit error', () => {
      formatRateLimitError(mockRes);

      expect(mockRes.status).toHaveBeenCalledWith(429);

      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.success).toBe(false);
      expect(callArg.code).toBe('RATE_LIMIT_EXCEEDED');
      expect(callArg.message).toContain('Too many requests');
    });

    test('should include retryAfter when provided', () => {
      formatRateLimitError(mockRes, 60);

      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.retryAfter).toBe(60);
    });

    test('should work without retryAfter', () => {
      formatRateLimitError(mockRes, null);

      const callArg = mockRes.json.mock.calls[0][0];
      expect(callArg.retryAfter).toBeUndefined();
    });
  });
});
