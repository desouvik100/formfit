/**
 * Feedback endpoint integration tests
 */

import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import app from '../../src/app.js';
import Feedback from '../../src/models/Feedback.js';

let mongoServer;

beforeAll(async () => {
  // Start in-memory MongoDB
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  
  // Connect to in-memory database and wait for indexes
  await mongoose.connect(mongoUri);
  await Feedback.createIndexes();
  
  // Set feature enabled
  process.env.FEEDBACK_ENABLED = 'true';
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('POST /api/v1/feedback', () => {
  
  test('should submit valid feedback successfully', async () => {
    const feedbackData = {
      category: 'bug',
      message: 'The image compression feature is not working properly on my device.',
      appVersion: '1.0.0',
      deviceInfo: {
        platform: 'android',
        osVersion: '13',
        deviceModel: 'Samsung Galaxy S21'
      }
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .send(feedbackData)
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.message).toContain('submitted successfully');
    expect(response.body.data.feedbackId).toBeDefined();

    // Verify in database
    const savedFeedback = await Feedback.findById(response.body.data.feedbackId);
    expect(savedFeedback).toBeTruthy();
    expect(savedFeedback.category).toBe('bug');
    expect(savedFeedback.message).toBe(feedbackData.message);
  });

  test('should accept feedback without optional fields', async () => {
    const feedbackData = {
      category: 'feature',
      message: 'Please add support for PDF password protection.'
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .send(feedbackData)
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.data.feedbackId).toBeDefined();
  });

  test('should reject feedback with invalid category', async () => {
    const feedbackData = {
      category: 'invalid-category',
      message: 'This should fail validation.'
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .send(feedbackData)
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors).toBeDefined();
    expect(response.body.errors[0].field).toBe('category');
  });

  test('should reject feedback with message too short', async () => {
    const feedbackData = {
      category: 'bug',
      message: 'Short'
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .send(feedbackData)
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].message).toContain('at least 10 characters');
  });

  test('should reject feedback with message too long', async () => {
    const feedbackData = {
      category: 'general',
      message: 'a'.repeat(2001) // 2001 characters
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .send(feedbackData)
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].message).toContain('not exceed 2000 characters');
  });

  test('should reject feedback with script tags', async () => {
    const feedbackData = {
      category: 'bug',
      message: 'This is a test <script>alert("XSS")</script> message that is long enough.'
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.2')
      .send(feedbackData)
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  test('should reject feedback with invalid app version format', async () => {
    const feedbackData = {
      category: 'feature',
      message: 'Please add dark mode support to the application.',
      appVersion: 'not-a-version'
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.3')
      .send(feedbackData)
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].field).toBe('appVersion');
  });

  test('should accept valid app version formats', async () => {
    const testCases = ['1.0.0', '2.5.3', '1.0.0-beta', '3.2.1-rc.1'];

    for (const version of testCases) {
      const response = await request(app)
        .post('/api/v1/feedback')
        .set('X-Forwarded-For', '10.1.0.4')
        .send({
          category: 'general',
          message: 'Testing app version validation with various formats.',
          appVersion: version
        })
        .expect(201);

      expect(response.body.success).toBe(true);
    }
  });

  test('should sanitize HTML tags from message', async () => {
    const feedbackData = {
      category: 'bug',
      message: 'The app crashes when I click <b>this button</b> on the home screen.'
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.5')
      .send(feedbackData)
      .expect(201);

    const savedFeedback = await Feedback.findById(response.body.data.feedbackId);
    expect(savedFeedback.message).not.toContain('<b>');
    expect(savedFeedback.message).not.toContain('</b>');
  });

  test('should enforce rate limiting', async () => {
    const feedbackData = {
      category: 'general',
      message: 'Rate limiting test message for the feedback endpoint.'
    };

    // Submit 5 feedback requests (the limit per hour) from a dedicated test IP
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/v1/feedback')
        .set('X-Forwarded-For', '10.1.0.99')
        .send(feedbackData)
        .expect(201);
    }

    // 6th request should be rate limited
    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.99')
      .send(feedbackData)
      .expect(429);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(response.body.message).toContain('Too many');
  });

  test('should handle missing required fields', async () => {
    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.6')
      .send({})
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors.length).toBeGreaterThan(0);
  });

  test('should store deviceInfo correctly when provided', async () => {
    const feedbackData = {
      category: 'support',
      message: 'I need help with the PDF merge feature in the application.',
      deviceInfo: {
        platform: 'Android',
        osVersion: '12.0',
        deviceModel: 'Pixel 6 Pro'
      }
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.7')
      .send(feedbackData)
      .expect(201);

    const savedFeedback = await Feedback.findById(response.body.data.feedbackId);
    expect(savedFeedback.deviceInfo.platform).toBe('android'); // Lowercase
    expect(savedFeedback.deviceInfo.osVersion).toBe('12.0');
    expect(savedFeedback.deviceInfo.deviceModel).toBe('Pixel 6 Pro');
  });

  test('should include timestamp in saved feedback', async () => {
    const feedbackData = {
      category: 'feature',
      message: 'Please add batch processing for multiple images at once.'
    };

    const beforeTime = new Date();
    
    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.8')
      .send(feedbackData)
      .expect(201);

    const afterTime = new Date();
    const savedFeedback = await Feedback.findById(response.body.data.feedbackId);
    
    expect(savedFeedback.createdAt).toBeDefined();
    expect(savedFeedback.createdAt.getTime()).toBeGreaterThanOrEqual(beforeTime.getTime());
    expect(savedFeedback.createdAt.getTime()).toBeLessThanOrEqual(afterTime.getTime());
  });

  test('should default processed to false', async () => {
    const feedbackData = {
      category: 'general',
      message: 'Great app! Would love to see more features added soon.'
    };

    const response = await request(app)
      .post('/api/v1/feedback')
      .set('X-Forwarded-For', '10.1.0.9')
      .send(feedbackData)
      .expect(201);

    const savedFeedback = await Feedback.findById(response.body.data.feedbackId);
    expect(savedFeedback.processed).toBe(false);
  });
});

describe('Feedback Model', () => {
  test('should have TTL index set for auto-deletion after 90 days', async () => {
    const indexes = await Feedback.collection.indexes();
    const createdAtIndex = indexes.find(
      idx => idx.expireAfterSeconds !== undefined
    );
    
    expect(createdAtIndex).toBeDefined();
    expect(createdAtIndex.expireAfterSeconds).toBe(90 * 24 * 60 * 60); // 90 days
  });

  test('should have compound index on category and createdAt', async () => {
    const indexes = await Feedback.collection.indexes();
    const compoundIndex = indexes.find(
      idx => idx.key && idx.key.category === 1 && idx.key.createdAt === -1
    );
    
    expect(compoundIndex).toBeDefined();
  });
});
