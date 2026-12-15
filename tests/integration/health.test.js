/**
 * Health endpoint integration tests
 */

import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import app from '../../src/app.js';

let mongoServer;

beforeAll(async () => {
  // Start in-memory MongoDB
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  
  // Connect to in-memory database
  await mongoose.connect(mongoUri);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('GET /api/v1/health', () => {
  
  test('should return 200 and health status', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('API is healthy');
    expect(response.body.data).toBeDefined();
  });

  test('should include all required health data fields', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200);

    const { data } = response.body;
    
    expect(data.status).toBe('operational');
    expect(data.application).toBe('DocSahayak API');
    expect(data.version).toBeDefined();
    expect(data.timestamp).toBeDefined();
    expect(data.database).toBeDefined();
    expect(data.environment).toBeDefined();
  });

  test('should return database status as connected', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200);

    // With in-memory MongoDB, should show connected
    expect(response.body.data.database).toBe('connected');
  });

  test('should return valid ISO 8601 timestamp', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200);

    const timestamp = response.body.data.timestamp;
    const date = new Date(timestamp);
    
    expect(date.toString()).not.toBe('Invalid Date');
    expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  test('should include security headers', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBeDefined();
    expect(response.headers['strict-transport-security']).toBeDefined();
  });

  test('should include rate limit headers', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200);

    expect(response.headers['ratelimit-limit']).toBeDefined();
    expect(response.headers['ratelimit-remaining']).toBeDefined();
    expect(response.headers['ratelimit-reset']).toBeDefined();
  });

  test('should have correct content-type', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .expect(200);

    expect(response.headers['content-type']).toMatch(/application\/json/);
  });

  test('should respond quickly (under 100ms)', async () => {
    const start = Date.now();
    
    await request(app)
      .get('/api/v1/health')
      .expect(200);

    const duration = Date.now() - start;
    expect(duration).toBeLessThan(100);
  });
});

describe('GET / (root endpoint)', () => {
  
  test('should return welcome message', async () => {
    const response = await request(app)
      .get('/')
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.message).toContain('DocSahayak API');
  });

  test('should include version and documentation link', async () => {
    const response = await request(app)
      .get('/')
      .expect(200);

    expect(response.body.version).toBeDefined();
    expect(response.body.documentation).toBeDefined();
  });
});

describe('404 Not Found', () => {
  
  test('should return 404 for non-existent route', async () => {
    const response = await request(app)
      .get('/api/v1/nonexistent')
      .expect(404);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('NOT_FOUND');
    expect(response.body.message).toContain('not found');
  });

  test('should return 404 for invalid API version', async () => {
    const response = await request(app)
      .get('/api/v999/health')
      .expect(404);

    expect(response.body.success).toBe(false);
  });
});
