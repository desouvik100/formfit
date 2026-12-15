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
