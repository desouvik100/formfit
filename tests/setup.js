/**
 * Test environment setup
 */

import { jest } from '@jest/globals';

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.PORT = '3001';
process.env.LOG_LEVEL = 'silent';

// Suppress console output during tests unless there's an error
global.console = {
  ...console,
  log: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
  error: console.error // Keep error logging
};

// Global test timeout
jest.setTimeout(10000);

export default {};
