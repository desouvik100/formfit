/**
 * Configuration endpoint integration tests
 */

import { describe, test, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';

describe('GET /api/v1/config', () => {
  
  test('should return 200 and configuration data', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toBeDefined();
  });

  test('should include version information', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { version } = response.body.data;
    
    expect(version).toBeDefined();
    expect(version.minimum).toBeDefined();
    expect(version.latest).toBeDefined();
    expect(version.updateRequired).toBeDefined();
  });

  test('should include maintenance information', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { maintenance } = response.body.data;
    
    expect(maintenance).toBeDefined();
    expect(maintenance.enabled).toBeDefined();
    expect(typeof maintenance.enabled).toBe('boolean');
  });

  test('should include all feature flags', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { features } = response.body.data;
    
    expect(features.passportPhoto).toBeDefined();
    expect(features.photoResize).toBeDefined();
    expect(features.signatureResize).toBeDefined();
    expect(features.imageCompression).toBeDefined();
    expect(features.pdfOperations).toBeDefined();
    expect(features.savedPresets).toBeDefined();
  });

  test('should include free and premium limits', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { limits } = response.body.data;
    
    expect(limits.free).toBeDefined();
    expect(limits.premium).toBeDefined();
    
    expect(limits.free.maxImageSizeMB).toBe(10);
    expect(limits.free.maxPdfSizeMB).toBe(25);
    expect(limits.free.dailyOperations).toBe(50);
    
    expect(limits.premium.maxImageSizeMB).toBe(50);
    expect(limits.premium.maxPdfSizeMB).toBe(100);
    expect(limits.premium.dailyOperations).toBe(-1);
  });

  test('should include ad configuration', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { ads } = response.body.data;
    
    expect(ads).toBeDefined();
    expect(ads.enabled).toBeDefined();
    expect(ads.strategy).toBe('optional_rewarded');
    expect(ads.adGated).toBeDefined();
    expect(ads.adGated.enabled).toBe(false);
    expect(ads.dailyLimits.adsRequired).toBe(false);
  });

  test('keeps tools available without mandatory ads', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { adGated, placement, frequencyBased, timing } = response.body.data.ads;
    expect(adGated.showBeforeFeatureUse).toBe(false);
    expect(placement.showAfterSuccessfulOperation).toBe(false);
    expect(frequencyBased.showAfterOperation).toBe(false);
    expect(timing.rewardedAdFreeMinutes).toBe(60);
  });

  test('should include premium configuration', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { premium } = response.body.data;
    
    expect(premium).toBeDefined();
    expect(premium.removeAds).toBe(true);
    expect(premium.productIds).toBeDefined();
    expect(premium.pricing).toBeDefined();
  });

  test('should include premium pricing', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { pricing } = response.body.data.premium;
    
    expect(pricing.lifetime).toBeDefined();
    expect(pricing.lifetime.amount).toBe(999);
    expect(pricing.lifetime.currency).toBe('INR');
    expect(pricing.lifetime.display).toBe('₹999');
    
    expect(pricing.monthly.amount).toBe(49);
    expect(pricing.yearly.amount).toBe(399);
  });

  test('should include supported image formats', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { imageFormats } = response.body.data;
    
    expect(imageFormats).toContain('jpg');
    expect(imageFormats).toContain('jpeg');
    expect(imageFormats).toContain('png');
    expect(imageFormats).toContain('webp');
  });

  test('should include feedback categories', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { feedbackCategories } = response.body.data;
    
    expect(feedbackCategories).toContain('bug');
    expect(feedbackCategories).toContain('feature');
    expect(feedbackCategories).toContain('general');
    expect(feedbackCategories).toContain('support');
  });

  test('should include legal URLs', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    const { legal } = response.body.data;
    
    expect(legal.privacyPolicyUrl).toBeDefined();
    expect(legal.termsUrl).toBeDefined();
  });

  test('should include rate limit headers', async () => {
    const response = await request(app)
      .get('/api/v1/config')
      .expect(200);

    expect(response.headers['ratelimit-limit']).toBeDefined();
    expect(response.headers['ratelimit-remaining']).toBeDefined();
  });

  test('should be cacheable (return same data on repeated calls)', async () => {
    const response1 = await request(app).get('/api/v1/config').expect(200);
    const response2 = await request(app).get('/api/v1/config').expect(200);

    expect(response1.body.data).toEqual(response2.body.data);
  });

  test('should respect rate limiting', async () => {
    // Make 31 requests (limit is 30/min for config endpoint)
    const requests = [];
    for (let i = 0; i < 31; i++) {
      requests.push(request(app).get('/api/v1/config'));
    }

    const responses = await Promise.all(requests);
    const rateLimited = responses.some(r => r.status === 429);

    expect(rateLimited).toBe(true);
  });
});
