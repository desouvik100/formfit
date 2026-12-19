/**
 * Legal routes, document limitations, and premium entitlement middleware tests
 */

import { describe, test, expect } from '@jest/globals';
import request from 'supertest';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { Document, Paragraph, HeadingLevel, Packer } from 'docx';
import { PDFDocument } from 'pdf-lib';
import app from '../../src/app.js';
import { convertDocxToPdf } from '../../src/services/docxToPdfConverter.js';

describe('Legal Pages & Document API', () => {
  test('GET /privacy serves Privacy policy HTML', async () => {
    const res = await request(app).get('/privacy').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Privacy policy');
    expect(res.text).toContain('AdMob');
    expect(res.text).toContain('Google Play processes payments');
  });

  test('GET /terms serves Terms of use HTML', async () => {
    const res = await request(app).get('/terms').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Terms of use');
  });

  test('GET /api/v1/documents/limitations returns limitations payload', async () => {
    const res = await request(app).get('/api/v1/documents/limitations').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.maxFileSizeMB).toBeDefined();
    expect(Array.isArray(res.body.data.limitations)).toBe(true);
  });

  test('POST /api/v1/documents/pdf-to-docx rejects missing file cleanly even with spoofed unverified token', async () => {
    const res = await request(app)
      .post('/api/v1/documents/pdf-to-docx')
      .set('X-Purchase-Token', 'spoofed_unverified_token_123456')
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NO_FILE_PROVIDED');
  });

  test('POST /api/v1/analytics/event records conversion telemetry and GET /analytics/summary returns metrics', async () => {
    const postRes = await request(app)
      .post('/api/v1/analytics/event')
      .send({
        category: 'conversion',
        action: 'pdf_to_docx_completed',
        tool: 'pdf_to_docx',
        platform: 'android',
        appVersion: '1.0.0'
      })
      .expect(201);

    expect(postRes.body.success).toBe(true);
    expect(postRes.body.data.category).toBe('conversion');

    const url = '/api/v1/analytics/summary';
    const previous = process.env.DOCSAHAYAK_METRICS_TOKEN;
    try {
      delete process.env.DOCSAHAYAK_METRICS_TOKEN;
      await request(app).get(url).expect(404);
      const token = 'x'.repeat(32);
      process.env.DOCSAHAYAK_METRICS_TOKEN = token;
      await request(app).get(url).set('Authorization', 'Bearer wrong').expect(401);
      const sumRes = await request(app).get(url).set('Authorization', 'Bearer ' + token).expect(200);
      expect(sumRes.body.success).toBe(true);
      expect(sumRes.body.data.byCategory.conversion).toBeGreaterThanOrEqual(1);
      expect(sumRes.body.data.conversionsByTool.pdf_to_docx).toBeGreaterThanOrEqual(1);
    } finally {
      if (previous === undefined) delete process.env.DOCSAHAYAK_METRICS_TOKEN;
      else process.env.DOCSAHAYAK_METRICS_TOKEN = previous;
    }
  });

  test('POST /api/v1/analytics/event validates invalid telemetry categories', async () => {
    const res = await request(app)
      .post('/api/v1/analytics/event')
      .send({ category: 'invalid_cat', action: 'test' })
      .expect(400);

    expect(res.body.success).toBe(false);
  });

  test('convertDocxToPdf converts OOXML .docx to valid multi-page/vector PDF', async () => {
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: 'DocSahayak Test Document', heading: HeadingLevel.HEADING_1 }),
            new Paragraph('Generated DOCX-to-PDF integration test paragraph with smart quotes \u201Chello\u201D.')
          ]
        }
      ]
    });
    const docxBuffer = await Packer.toBuffer(doc);
    const inPath = path.join(os.tmpdir(), `ff_test_${Date.now()}.docx`);
    const outPath = path.join(os.tmpdir(), `ff_test_${Date.now()}.pdf`);

    try {
      await fs.writeFile(inPath, docxBuffer);
      const result = await convertDocxToPdf(inPath, outPath);
      expect(result.success).toBe(true);
      expect(result.pageCount).toBeGreaterThanOrEqual(1);
      const pdfBytes = await fs.readFile(outPath);
      const parsedPdf = await PDFDocument.load(pdfBytes);
      expect(parsedPdf.getPageCount()).toBeGreaterThanOrEqual(1);
    } finally {
      await fs.rm(inPath, { force: true });
      await fs.rm(outPath, { force: true });
    }
  });
});

test('browser access requires an explicit origin, even with a wildcard configured', async () => {
  const { config } = await import('../../src/config/environment.js');
  const previous = config.cors.origins;
  try {
    config.cors.origins = ['*', 'https://allowed.example'];
    const blocked = await request(app).get('/').set('Origin', 'https://other.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    const allowed = await request(app).get('/').set('Origin', 'https://allowed.example');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://allowed.example');
    expect(allowed.headers['access-control-allow-credentials']).toBeUndefined();
    await request(app).get('/').expect(200);
  } finally {
    config.cors.origins = previous;
  }
});

test('analytics rejects nested and oversized metadata', async () => {
  const send = metadata => request(app).post('/api/v1/analytics/event')
    .send({ category: 'conversion', action: 'done', metadata });
  await send({ nested: { content: 'private' } }).expect(400);
  await send({ value: 'a'.repeat(9000) }).expect(413);
});

test('download serves complete private outputs only and handles cleanup and expiry', async () => {
  const { createJob, deleteJob, updateJob } = await import('../../src/services/inMemoryJobStore.js');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'download-'));
  const jobId = 'c91e8feb-2bbb-4e70-b770-16d75d8332ab';
  const url = '/api/v1/documents/download/' + jobId;
  const outputFilePath = path.join(dir, 'result.pdf');
  const bytes = Buffer.from('%PDF-1.7\n%%EOF');
  try {
    createJob({ jobId, type: 'docx-to-pdf', status: 'completed', outputFilePath,
      outputSizeBytes: bytes.length, outputFileName: 'result.pdf' });
    await request(app).get(url).expect(404);
    await fs.writeFile(outputFilePath, bytes.subarray(0, 5));
    const broken = await request(app).get(url).expect(500);
    expect(broken.body.code).toBe('INCOMPLETE_OUTPUT');
    expect(broken.headers['content-disposition']).toBeUndefined();
    await fs.writeFile(outputFilePath, bytes);
    const response = await request(app).get(url).expect(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.headers['content-type']).toMatch(/application\/pdf/);
    expect(response.body).toEqual(bytes);
    updateJob(jobId, { createdAt: new Date(Date.now() - 3601000) });
    await request(app).get(url).expect(410);
  } finally {
    deleteJob(jobId);
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('legal page assets load on the API host', async () => {
  await request(app).get('/mark.svg').expect('Content-Type', /image\/svg/).expect(200);
  await request(app).get('/site.css').expect('Content-Type', /text\/css/).expect(200);
});
