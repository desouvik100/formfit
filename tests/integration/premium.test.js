/**
 * Premium verification endpoint integration tests
 */

import { describe, test, expect, beforeAll, afterAll, beforeEach, jest } from '@jest/globals';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import app from '../../src/app.js';
import PurchaseVerification from '../../src/models/PurchaseVerification.js';

let mongoServer;

// Mock Google Play API
const mockGooglePlayAPI = () => {
  jest.unstable_mockModule('googleapis', () => ({
    google: {
      auth: {
        JWT: jest.fn().mockImplementation(() => ({}))
      },
      androidpublisher: jest.fn().mockReturnValue({
        purchases: {
          products: {
            get: jest.fn().mockResolvedValue({
              data: {
                kind: 'androidpublisher#productPurchase',
                purchaseTimeMillis: '1699632000000',
                purchaseState: 0,
                consumptionState: 0,
                orderId: 'GPA.1234-5678-9012-34567',
                purchaseType: 0,
                acknowledgementState: 1
              }
            })
          }
        }
      })
    }
  }));
};

beforeAll(async () => {
  // Start in-memory MongoDB
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  
  // Connect to in-memory database and ensure indexes exist
  await mongoose.connect(mongoUri);
  await PurchaseVerification.createIndexes();
  
  // Set feature enabled
  process.env.PREMIUM_VERIFICATION_ENABLED = 'true';
  process.env.GOOGLE_PLAY_PACKAGE_NAME = 'com.souvikde.docsahayak';
  process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL = 'test@test.iam.gserviceaccount.com';
  process.env.GOOGLE_PLAY_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\nMOCK_KEY\n-----END PRIVATE KEY-----';
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  // Clear verification collection
  await PurchaseVerification.deleteMany({});
});

describe('POST /api/v1/premium/verify', () => {
  
  test('should validate purchase token is required', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .send({
        productId: 'docsahayak_premium_lifetime',
        packageName: 'com.souvikde.docsahayak'
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors.some(e => e.field === 'purchaseToken')).toBe(true);
  });

  test('should validate product ID is required', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .send({
        purchaseToken: 'test_purchase_token_12345',
        packageName: 'com.souvikde.docsahayak'
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors.some(e => e.field === 'productId')).toBe(true);
  });

  test('should validate package name is required', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .send({
        purchaseToken: 'test_purchase_token_12345',
        productId: 'docsahayak_premium_lifetime'
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors.some(e => e.field === 'packageName')).toBe(true);
  });

  test('should reject purchase token that is too short', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .send({
        purchaseToken: 'short',
        productId: 'docsahayak_premium_lifetime',
        packageName: 'com.souvikde.docsahayak'
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].message).toContain('at least 10 characters');
  });

  test('should reject invalid product ID format', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .send({
        purchaseToken: 'test_purchase_token_12345',
        productId: 'invalid product with spaces!',
        packageName: 'com.souvikde.docsahayak'
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].message).toContain('invalid characters');
  });

  test('should reject invalid package name format', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .send({
        purchaseToken: 'test_purchase_token_12345',
        productId: 'docsahayak_premium_lifetime',
        packageName: 'InvalidPackageName'
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].message).toContain('Invalid package name format');
  });

  test('should reject package name that does not match configuration', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .send({
        purchaseToken: 'test_purchase_token_12345',
        productId: 'docsahayak_premium_lifetime',
        packageName: 'com.other.app'
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].message).toContain('does not match configured application');
  });

  test('should accept valid product ID formats', async () => {
    const validProductIds = [
      'premium_lifetime',
      'docsahayak_premium',
      'premium-subscription',
      'premium.v2'
    ];

    for (const productId of validProductIds) {
      const response = await request(app)
        .post('/api/v1/premium/verify')
        .set('X-Forwarded-For', '10.2.0.2')
        .send({
          purchaseToken: 'test_purchase_token_12345',
          productId,
          packageName: 'com.souvikde.docsahayak'
        });

      // Will fail at Google Play API (not configured in test), 
      // but validation should pass
      expect(response.body.code).not.toBe('VALIDATION_ERROR');
    }
  });

  test('should return error when Google Play API is not configured', async () => {
    // Temporarily remove config
    const originalEmail = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL;
    delete process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL;

    const response = await request(app)
      .post('/api/v1/premium/verify')
      .set('X-Forwarded-For', '10.2.0.3')
      .send({
        purchaseToken: 'test_purchase_token_12345',
        productId: 'docsahayak_premium_lifetime',
        packageName: 'com.souvikde.docsahayak'
      })
      .expect(502);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('EXTERNAL_API_ERROR');
    expect(response.body.message).toContain('not configured');

    // Restore config
    process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL = originalEmail;
  });

  test('should enforce rate limiting', async () => {
    const verificationData = {
      purchaseToken: 'test_purchase_token_12345',
      productId: 'docsahayak_premium_lifetime',
      packageName: 'com.souvikde.docsahayak'
    };

    // Submit 10 requests (the limit per minute) from dedicated IP
    for (let i = 0; i < 10; i++) {
      await request(app)
        .post('/api/v1/premium/verify')
        .set('X-Forwarded-For', '10.2.0.99')
        .send(verificationData);
    }

    // 11th request should be rate limited
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .set('X-Forwarded-For', '10.2.0.99')
      .send(verificationData)
      .expect(429);

    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  test('should include rate limit headers', async () => {
    const response = await request(app)
      .post('/api/v1/premium/verify')
      .set('X-Forwarded-For', '10.2.0.4')
      .send({
        purchaseToken: 'test_purchase_token_12345',
        productId: 'docsahayak_premium_lifetime',
        packageName: 'com.souvikde.docsahayak'
      });

    expect(response.headers['ratelimit-limit']).toBeDefined();
    expect(response.headers['ratelimit-remaining']).toBeDefined();
    expect(response.headers['ratelimit-reset']).toBeDefined();
  });
});

describe('PurchaseVerification Model', () => {
  test('should have unique index on purchaseTokenHash', async () => {
    const indexes = await PurchaseVerification.collection.indexes();
    const tokenHashIndex = indexes.find(
      idx => idx.key && idx.key.purchaseTokenHash === 1 && idx.unique === true
    );
    
    expect(tokenHashIndex).toBeDefined();
  });

  test('should have TTL index set for re-verification after 30 days', async () => {
    const indexes = await PurchaseVerification.collection.indexes();
    const ttlIndex = indexes.find(
      idx => idx.expireAfterSeconds !== undefined
    );
    
    expect(ttlIndex).toBeDefined();
    expect(ttlIndex.expireAfterSeconds).toBe(30 * 24 * 60 * 60); // 30 days
  });

  test('should have compound index on productId and isActive', async () => {
    const indexes = await PurchaseVerification.collection.indexes();
    const compoundIndex = indexes.find(
      idx => idx.key && idx.key.productId === 1 && idx.key.isActive === 1
    );
    
    expect(compoundIndex).toBeDefined();
  });

  test('should create verification with required fields', async () => {
    const verification = new PurchaseVerification({
      purchaseTokenHash: 'abc123hash',
      productId: 'premium_lifetime',
      packageName: 'com.souvikde.docsahayak',
      purchaseState: 0,
      isActive: true
    });

    await verification.save();

    expect(verification._id).toBeDefined();
    expect(verification.purchaseTokenHash).toBe('abc123hash');
    expect(verification.verifiedAt).toBeDefined();
    expect(verification.lastChecked).toBeDefined();
  });

  test('should prevent duplicate purchaseTokenHash', async () => {
    const data = {
      purchaseTokenHash: 'duplicate_hash',
      productId: 'premium_lifetime',
      packageName: 'com.souvikde.docsahayak',
      purchaseState: 0
    };

    await new PurchaseVerification(data).save();

    // Try to create another with same hash
    await expect(
      new PurchaseVerification(data).save()
    ).rejects.toThrow();
  });

  test('should have markAsInactive method', async () => {
    const verification = await new PurchaseVerification({
      purchaseTokenHash: 'test_hash',
      productId: 'premium_lifetime',
      packageName: 'com.souvikde.docsahayak',
      purchaseState: 0,
      isActive: true
    }).save();

    await verification.markAsInactive('refunded');

    expect(verification.isActive).toBe(false);
  });

  test('should have findActiveVerification static method', async () => {
    await new PurchaseVerification({
      purchaseTokenHash: 'active_hash',
      productId: 'premium_lifetime',
      packageName: 'com.souvikde.docsahayak',
      purchaseState: 0,
      isActive: true
    }).save();

    const found = await PurchaseVerification.findActiveVerification('active_hash');
    
    expect(found).toBeTruthy();
    expect(found.purchaseTokenHash).toBe('active_hash');
    expect(found.isActive).toBe(true);
  });
});

test('document entitlement uses only recent verified records without starting Play verification', async () => {
  const { checkEntitlement } = await import('../../src/services/premiumService.js');
  const productId = 'docsahayak_premium_monthly';
  const record = {
    packageName: 'com.souvikde.docsahayak', productType: 'subs', productId,
    lastChecked: new Date(), googleResponse: { acknowledgementState: 1 },
  };
  const lookup = jest.spyOn(PurchaseVerification, 'findActiveVerification')
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...record, lastChecked: new Date(0) })
    .mockResolvedValueOnce(record);
  const writes = jest.spyOn(PurchaseVerification, 'findOneAndUpdate');
  try {
    const check = () => checkEntitlement('test-cache-only-token', productId);
    expect((await check()).isPremium).toBe(false);
    expect((await check()).isPremium).toBe(false);
    expect((await check()).isPremium).toBe(true);
    expect(writes).not.toHaveBeenCalled();
  } finally {
    lookup.mockRestore();
    writes.mockRestore();
  }
});
