/**
 * DOCX-to-PDF Converter Service
 * Uses LibreOffice headless when available (e.g. Docker cloud builds),
 * and falls back cleanly to a pure-Node DOCX XML -> vector PDF engine (node-stream-zip + pdf-lib)
 * on local Windows/serverless hosts where LibreOffice is not installed.
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import StreamZip from 'node-stream-zip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { logger } from '../config/logger.js';

const execFileAsync = promisify(execFile);

const CONVERSION_TIMEOUT_MS = 30000;

const getCandidateBinaries = () => {
  const candidates = [];
  if (process.env.LIBREOFFICE_PATH) {
    candidates.push(process.env.LIBREOFFICE_PATH);
  }
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
    );
  }
  candidates.push('libreoffice', 'soffice');
  return [...new Set(candidates)];
};

/**
 * Check if LibreOffice is installed and resolve executable path
 */
export async function checkLibreOfficeInstallation() {
  for (const candidate of getCandidateBinaries()) {
    try {
      if (path.isAbsolute(candidate) && !fsSync.existsSync(candidate)) {
        continue;
      }
      const { stdout } = await execFileAsync(candidate, ['--version'], {
        timeout: 4000
      });
      const version = (stdout || '').trim() || candidate;
      logger.info(`LibreOffice detected: ${version}`);
      return { installed: true, command: candidate, version };
    } catch {
      // Try next binary candidate
    }
  }

  return {
    installed: false,
    engine: 'node-fallback',
    error: 'LibreOffice binary not installed; using built-in DOCX-to-PDF vector engine'
  };
}

/**
 * Convert DOCX/DOC to PDF via LibreOffice headless
 */
async function convertDocxWithLibreOffice(binaryCmd, inputPath, outputPath) {
  const startTime = Date.now();
  const outputDir = path.dirname(outputPath);
  const inputFileName = path.basename(inputPath);
  const expectedOutputName = inputFileName.replace(/\.(docx?|odt)$/i, '.pdf');
  const tempOutputPath = path.join(outputDir, expectedOutputName);

  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'docsahayak-'));
  try {
    await execFileAsync(binaryCmd, [
      '-env:UserInstallation=' + pathToFileURL(profile).href,
      '--headless', '--convert-to', 'pdf', '--outdir', outputDir, inputPath
    ], { timeout: CONVERSION_TIMEOUT_MS, maxBuffer: 1024 * 1024 });
  } finally {
    await fs.rm(profile, { recursive: true, force: true });
  }

  await fs.access(tempOutputPath);
  if (tempOutputPath !== outputPath) {
    await fs.rename(tempOutputPath, outputPath);
  }

  const stats = await fs.stat(outputPath);
  const pdfDoc = await PDFDocument.load(await fs.readFile(outputPath), { ignoreEncryption: true });
  return {
    success: true,
    outputPath,
    outputSizeBytes: stats.size,
    pageCount: pdfDoc.getPageCount(),
    conversionTimeMs: Date.now() - startTime,
    engine: 'libreoffice'
  };
}

const decodeXmlEntities = (raw = '') =>
  raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

/**
 * Normalize text strictly to WinAnsi printable characters supported by pdf-lib standard fonts
 */
const sanitizeForPdfWinAnsi = (text = '') =>
  text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, () => {
      throw new Error('Conversion needs LibreOffice to preserve these characters. Please retry later.');
    });

/**
 * Extract structured text blocks (headings, bullets, paragraphs) from DOCX OOXML
 */
async function extractDocxBlocks(inputPath) {
  const zip = new StreamZip.async({ file: inputPath });
  try {
    const entry = await zip.entry('word/document.xml');
    const limit = 8 * 1024 * 1024;
    if (!entry || entry.size > limit) throw new Error('Conversion requires a smaller, valid Word document.');
    const stream = await zip.stream(entry);
    const chunks = [];
    let length = 0;
    for await (const chunk of stream) {
      length += chunk.length;
      if (length > limit) throw new Error('Conversion requires a smaller Word document.');
      chunks.push(chunk);
    }
    const docBuffer = Buffer.concat(chunks);
    const xml = docBuffer.toString('utf8');

    const blocks = [];
    const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
    let pMatch;

    while ((pMatch = pRegex.exec(xml)) !== null) {
      const pXml = pMatch[1];
      const styleMatch = pXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
      const styleVal = (styleMatch?.[1] || '').toLowerCase();
      const isTitle = styleVal === 'title' || styleVal === 'heading1';
      const isHeading = isTitle || styleVal.startsWith('heading') || styleVal === 'subtitle';
      const isBullet = /<w:numPr\b/i.test(pXml);
      const isBold = /<w:b(?:\s+w:val="(?:true|1)")?\s*\/>/i.test(pXml);

      const textParts = [];
      const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g;
      let tMatch;
      while ((tMatch = tokenRegex.exec(pXml)) !== null) {
        if (tMatch[1] !== undefined) {
          textParts.push(decodeXmlEntities(tMatch[1]));
        } else if (tMatch[2] === 'tab') {
          textParts.push('    ');
        } else {
          textParts.push('\n');
        }
      }

      const rawText = sanitizeForPdfWinAnsi(textParts.join('').replace(/\r/g, ''));
      const trimmed = rawText.trim();
      if (!trimmed) {
        if (blocks.length > 0 && blocks[blocks.length - 1].kind !== 'spacer') {
          blocks.push({ kind: 'spacer', text: '' });
        }
        continue;
      }

      blocks.push({
        kind: isTitle ? 'h1' : isHeading ? 'h2' : 'body',
        text: isBullet ? `• ${trimmed}` : trimmed,
        bold: isHeading || isBold,
      });
    }

    if (blocks.length === 0) {
      throw new Error('Conversion requires a Word document with readable text or LibreOffice.');
    }

    return blocks;
  } finally {
    await zip.close();
  }
}

const wrapTextLine = (font, text, fontSize, maxWidth) => {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        // Hard-break long unbroken token
        let slice = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(slice + ch, fontSize) > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
};

/**
 * Pure-Node DOCX -> multi-page A4 vector PDF fallback
 */
async function convertDocxXmlToPdf(inputPath, outputPath) {
  const startTime = Date.now();
  const ext = path.extname(inputPath).toLowerCase();
  if (ext === '.doc') {
    throw new Error(
      'Legacy binary .doc files require LibreOffice on the server. Please save as .docx or deploy via the Docker image.'
    );
  }

  const blocks = await extractDocxBlocks(inputPath);
  const pdfDoc = await PDFDocument.create();
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_W = 595.28; // A4 width
  const PAGE_H = 841.89; // A4 height
  const MARGIN_X = 52;
  const MARGIN_TOP = 56;
  const MARGIN_BOTTOM = 54;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;

  let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let cursorY = PAGE_H - MARGIN_TOP;

  const ensureSpace = (neededH) => {
    if (cursorY - neededH < MARGIN_BOTTOM) {
      page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      cursorY = PAGE_H - MARGIN_TOP;
    }
  };

  for (const block of blocks) {
    if (block.kind === 'spacer') {
      cursorY -= 8;
      continue;
    }

    const fontSize = block.kind === 'h1' ? 16 : block.kind === 'h2' ? 13 : 11;
    const lineHeight = fontSize * 1.42;
    const font = block.bold ? boldFont : regularFont;
    const color = block.kind === 'h1' ? rgb(0.08, 0.09, 0.16) : rgb(0.14, 0.16, 0.22);

    const paragraphs = block.text.split('\n');
    for (const para of paragraphs) {
      const lines = wrapTextLine(font, para, fontSize, CONTENT_W);
      for (const line of lines) {
        ensureSpace(lineHeight);
        page.drawText(line, {
          x: MARGIN_X,
          y: cursorY - fontSize,
          size: fontSize,
          font,
          color
        });
        cursorY -= lineHeight;
      }
    }

    cursorY -= block.kind === 'body' ? 6 : 10;
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  await fs.writeFile(outputPath, pdfBytes);

  return {
    success: true,
    outputPath,
    outputSizeBytes: pdfBytes.length,
    pageCount: pdfDoc.getPageCount(),
    conversionTimeMs: Date.now() - startTime,
    engine: 'node-fallback'
  };
}

/**
 * Convert DOCX to PDF using LibreOffice headless if installed, otherwise built-in OOXML vector engine
 */
export async function convertDocxToPdf(inputPath, outputPath) {
  try {
    await fs.access(inputPath);

    const libre = await checkLibreOfficeInstallation();
    if (libre.installed && libre.command) {
      try {
        logger.info('Converting DOCX to PDF via LibreOffice');
        return await convertDocxWithLibreOffice(libre.command, inputPath, outputPath);
      } catch (err) {
        if (err.code !== 'ENOENT') {
          if (err.killed || err.signal === 'SIGTERM') {
            throw new Error('Conversion timed out. Document may be too complex or large.');
          }
          logger.warn('LibreOffice failed, trying Node vector fallback');
        }
      }
    }

    logger.info('Converting DOCX to PDF via built-in OOXML vector engine');
    return await convertDocxXmlToPdf(inputPath, outputPath);
  } catch (error) {
    logger.error('DOCX to PDF conversion failed:', error);
    throw new Error(error.message.startsWith('Conversion') || error.message.startsWith('Legacy')
      ? error.message
      : `Conversion failed: ${error.message}`);
  }
}

/**
 * Validate DOCX file before conversion
 */
export async function validateDocxFile(filePath) {
  try {
    const stats = await fs.stat(filePath);
    const maxSize = 100 * 1024 * 1024;
    if (stats.size > maxSize) {
      throw new Error('DOCX file too large for conversion (max 100MB)');
    }
    await fs.access(filePath, fsSync.constants.R_OK);
    return { valid: true, sizeBytes: stats.size };
  } catch (error) {
    logger.error('DOCX validation failed:', error);
    throw new Error(`Invalid DOCX file: ${error.message}`);
  }
}

export function estimateConversionTime(fileSizeBytes) {
  const sizeMB = fileSizeBytes / (1024 * 1024);
  const estimatedSeconds = Math.ceil(sizeMB * 2) + 5;
  return Math.min(estimatedSeconds, 30);
}

export function getSupportedInputFormats() {
  return [
    { extension: '.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', description: 'Word 2007+' },
    { extension: '.doc', mimeType: 'application/msword', description: 'Word 97-2003' },
    { extension: '.odt', mimeType: 'application/vnd.oasis.opendocument.text', description: 'OpenDocument Text' }
  ];
}

export default {
  convertDocxToPdf,
  validateDocxFile,
  checkLibreOfficeInstallation,
  estimateConversionTime,
  getSupportedInputFormats
};
