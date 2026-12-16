import { test, expect } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import StreamZip from 'node-stream-zip';
import { PDFDocument } from 'pdf-lib';
import { convertPdfToDocx } from '../../src/services/pdfToDocxConverter.js';
import { convertDocxToPdf } from '../../src/services/docxToPdfConverter.js';

test('PDF to Word preserves line order without injected text and converts back', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'roundtrip-'));
  try {
    const src = path.join(dir, 'source.pdf');
    const doc = path.join(dir, 'result.docx');
    const dest = path.join(dir, 'final.pdf');
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    await fs.writeFile(src, await pdf.save());
    await expect(convertPdfToDocx(src, doc)).rejects.toThrow(/scanned/);
    page.drawText('First line', { x: 50, y: 720 });
    page.drawText('Second line', { x: 50, y: 640 });
    pdf.addPage().drawText('Last page', { x: 50, y: 720 });
    await fs.writeFile(src, await pdf.save());
    await expect(convertPdfToDocx(src, doc, { maxPages: 1 })).rejects.toThrow(/too many pages/);
    await expect(convertPdfToDocx(src, doc, { maxSizeBytes: 1 })).rejects.toThrow(/too large/);
    expect((await convertPdfToDocx(src, doc)).pageCount).toBe(2);
    const zip = new StreamZip.async({ file: doc });
    try {
      const xml = (await zip.entryData('word/document.xml')).toString();
      expect(xml).toMatch(/First line.*?<\/w:p>.*?Second line.*?<\/w:p>.*?Last page/s);
      expect(xml).not.toContain('Converted from PDF');
    } finally {
      await zip.close();
    }
    await convertDocxToPdf(doc, dest);
    expect((await PDFDocument.load(await fs.readFile(dest))).getPageCount()).toBeGreaterThan(0);
    await fs.writeFile(src, 'not a PDF');
    await expect(convertPdfToDocx(src, doc)).rejects.toThrow();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 45000);

test('Bengali and Hindi survive a Word round trip or fail explicitly without LibreOffice', async () => {
  const { Document, Paragraph, Packer } = await import('docx');
  const { checkLibreOfficeInstallation } = await import('../../src/services/docxToPdfConverter.js');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'script-check-'));
  const original = path.join(dir, 'language.docx');
  const pdf = path.join(dir, 'output.pdf');
  const converted = path.join(dir, 'converted.docx');
  const lines = ['DocSahayak', 'বাংলা ভাষা', 'हिन्दी भाषा'];
  try {
    const doc = new Document({ sections: [{ children: lines.map(text => new Paragraph(text)) }] });
    await fs.writeFile(original, await Packer.toBuffer(doc));
    if (!(await checkLibreOfficeInstallation()).installed) {
      await expect(convertDocxToPdf(original, pdf)).rejects.toThrow(/preserve these characters/);
      await expect(fs.access(pdf)).rejects.toThrow();
      return;
    }
    expect((await convertDocxToPdf(original, pdf)).engine).toBe('libreoffice');
    await convertPdfToDocx(pdf, converted);
    const zip = new StreamZip.async({ file: converted });
    try {
      const xml = (await zip.entryData('word/document.xml')).toString();
      for (const line of lines) expect(xml).toContain(line);
      expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    } finally {
      await zip.close();
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 45000);

test('image-only and mixed PDFs produce editable Word text in page order', async () => {
  const { createCanvas } = await import('@napi-rs/canvas');
  const canvas = createCanvas(1200, 600);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 1200, 600);
  ctx.fillStyle = 'black';
  ctx.font = '70px sans-serif';
  ctx.fillText('Invoice number 12345', 80, 260);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'scan-test-'));
  try {
    const pdf = await PDFDocument.create();
    const scan = await pdf.embedPng(canvas.toBuffer('image/png'));
    pdf.addPage([600, 300]).drawImage(scan, { width: 600, height: 300 });
    const src = path.join(dir, 'source.pdf');
    for (const mixed of [false, true]) {
      if (mixed) {
        pdf.insertPage(0).drawText('Before scan', { x: 50, y: 500 });
        pdf.addPage().drawText('After scan', { x: 50, y: 500 });
      }
      await fs.writeFile(src, await pdf.save());
      const file = path.join(dir, String(mixed) + '.docx');
      await convertPdfToDocx(src, file);
      const zip = new StreamZip.async({ file });
      try {
        const xml = (await zip.entryData('word/document.xml')).toString();
        expect(xml).toMatch(mixed ? /Before scan.*Invoice number 12345.*After scan/s : /Invoice number 12345/);
      } finally {
        await zip.close();
      }
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 45000);

test('retains unreadable pages as images alone and between readable pages', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'scan-fallback-'));
  try {
    const pdf = await PDFDocument.create();
    pdf.addPage([400, 600]).drawRectangle({ x: 30, y: 70, width: 300, height: 300 });
    for (const mixed of [false, true]) {
      if (mixed) {
        pdf.insertPage(0).drawText('Start here', { x: 30, y: 600 });
        pdf.addPage();
        pdf.addPage().drawText('End here', { x: 30, y: 600 });
      }
      const src = path.join(dir, 'input.pdf');
      const file = path.join(dir, 'result.docx');
      await fs.writeFile(src, await pdf.save());
      await convertPdfToDocx(src, file);
      const zip = new StreamZip.async({ file });
      try {
        const xml = (await zip.entryData('word/document.xml')).toString();
        expect(xml).toMatch(mixed ? /Start here.*Page 2 .*image only.*w:drawing.*End here/s : /Page 1 .*image only.*w:drawing/s);
        const media = Object.keys(await zip.entries()).filter(name => name.startsWith('word/media/') && !name.endsWith('/'));
        expect(media).toHaveLength(1);
        expect((await zip.entryData(media[0])).subarray(0, 2).toString('hex')).toBe('ffd8');
      } finally { await zip.close(); }
    }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}, 45000);
