/**
 * PDF-to-DOCX Converter Service
 * Uses pdf-lib for text extraction and basic DOCX generation
 * Note: Limited to text-based PDFs, no OCR support
 */

import { PDFDocument } from 'pdf-lib';
import fs from 'fs/promises';
import { logger } from '../config/logger.js';
import { Document, Paragraph, TextRun, Packer, HeadingLevel } from 'docx';

// Conversion configuration defaults
const MAX_PDF_SIZE_MB = 25;
const MAX_PAGES = 50;

/**
 * Extract text from PDF using pdf-lib
 */
async function extractTextFromPdf(pdfPath, maxPages = MAX_PAGES) {
  try {
    const pdfBuffer = await fs.readFile(pdfPath);
    const pdfDoc = await PDFDocument.load(pdfBuffer);

    const pageCount = pdfDoc.getPageCount();

    if (pageCount > maxPages) {
      throw new Error(`PDF has too many pages (${pageCount}). Maximum supported: ${maxPages} pages.`);
    }

    logger.info(`Extracting text from ${pageCount} pages`);

    const textContent = await extractTextWithPdfJs(pdfBuffer);

    return {
      text: textContent,
      pageCount,
      hasText: textContent.trim().length > 0
    };
  } catch (error) {
    logger.error('PDF text extraction failed:', error);
    throw new Error(`Failed to extract text from PDF: ${error.message}`);
  }
}

/**
 * Extract text using pdf.js (pdfjs-dist)
 */
async function extractTextWithPdfJs(pdfBuffer) {
  try {
    // Dynamic import to handle if library is not installed
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    
    // Load PDF
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
      verbosity: 0
    });
    
    const pdf = await loadingTask.promise;
    const numPages = pdf.numPages;
    
    let fullText = '';
    
    // Extract text from each page
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      
      // Combine text items
      const pageText = textContent.items
        .map(item => item.str)
        .join(' ');
      
      fullText += pageText + '\n\n';
    }
    
    return fullText.trim();
    
  } catch (error) {
    logger.warn('pdfjs-dist not available, falling back to basic extraction:', error.message);
    
    // Fallback: Return error message for scanned PDFs
    return '';
  }
}

/**
 * Generate DOCX from extracted text
 */
async function generateDocx(textContent, pageCount) {
  try {
    // Split text into paragraphs
    const paragraphs = textContent
      .split('\n')
      .filter(line => line.trim().length > 0)
      .map(line => new Paragraph({
        children: [new TextRun(line)],
        spacing: { after: 200 }
      }));

    // Create document
    const doc = new Document({
      sections: [{
        properties: {
          page: {
            margin: {
              top: 720,    // 0.5 inch
              right: 720,
              bottom: 720,
              left: 720
            }
          }
        },
        children: [
          new Paragraph({
            text: `Converted from PDF (${pageCount} pages)`,
            heading: HeadingLevel.HEADING_2,
            spacing: { after: 400 }
          }),
          ...paragraphs
        ]
      }]
    });

    // Generate buffer
    const buffer = await Packer.toBuffer(doc);
    return buffer;

  } catch (error) {
    logger.error('DOCX generation failed:', error);
    throw new Error(`Failed to generate DOCX: ${error.message}`);
  }
}

/**
 * Convert PDF to DOCX
 */
export async function convertPdfToDocx(inputPath, outputPath, options = {}) {
  const startTime = Date.now();
  const maxSizeBytes = options.maxSizeBytes || MAX_PDF_SIZE_MB * 1024 * 1024;
  const maxSizeMB = maxSizeBytes / (1024 * 1024);
  const maxPages = options.maxPages || MAX_PAGES;

  try {
    logger.info(`Converting PDF to DOCX: ${inputPath}`);

    // Validate PDF file against caller tier limit (25 MB free, 100 MB premium)
    const stats = await fs.stat(inputPath);
    const sizeMB = stats.size / (1024 * 1024);

    if (stats.size > maxSizeBytes) {
      throw new Error(`PDF file too large (${sizeMB.toFixed(1)} MB). Maximum: ${maxSizeMB.toFixed(0)} MB.`);
    }

    // Extract text from PDF
    const { text, pageCount, hasText } = await extractTextFromPdf(inputPath, maxPages);

    // Check if PDF has extractable text
    if (!hasText) {
      throw new Error(
        'This PDF appears to be scanned or image-based. Text extraction is not possible without OCR. ' +
        'Please use a text-based PDF created from Word, Google Docs, or similar applications.'
      );
    }

    logger.info(`Extracted ${text.length} characters from ${pageCount} pages`);

    // Generate DOCX
    const docxBuffer = await generateDocx(text, pageCount);

    // Write to output file
    await fs.writeFile(outputPath, docxBuffer);

    const outputStats = await fs.stat(outputPath);
    const conversionTime = Date.now() - startTime;

    logger.info(`PDF to DOCX conversion completed: ${outputPath} (${outputStats.size} bytes, ${conversionTime}ms)`);

    return {
      success: true,
      outputPath,
      outputSizeBytes: outputStats.size,
      conversionTimeMs: conversionTime,
      pageCount,
      limitations: [
        'Complex layouts and formatting may not be preserved',
        'Images and graphics are not included',
        'Tables may require manual adjustment',
        'Font styles are simplified'
      ]
    };

  } catch (error) {
    const conversionTime = Date.now() - startTime;
    logger.error('PDF to DOCX conversion failed:', error);
    throw error;
  }
}

/**
 * Validate PDF file before conversion
 */
export async function validatePdfFile(filePath) {
  try {
    const stats = await fs.stat(filePath);
    const sizeMB = stats.size / (1024 * 1024);
    
    if (sizeMB > MAX_PDF_SIZE_MB) {
      throw new Error(`PDF file too large (${sizeMB.toFixed(1)} MB). Maximum: ${MAX_PDF_SIZE_MB} MB`);
    }

    // Try to load PDF to check if it's valid
    const pdfBuffer = await fs.readFile(filePath);
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    const pageCount = pdfDoc.getPageCount();

    if (pageCount > MAX_PAGES) {
      throw new Error(`PDF has too many pages (${pageCount}). Maximum: ${MAX_PAGES} pages`);
    }

    return {
      valid: true,
      sizeBytes: stats.size,
      pageCount
    };

  } catch (error) {
    logger.error('PDF validation failed:', error);
    throw new Error(`Invalid PDF file: ${error.message}`);
  }
}

/**
 * Check if PDF is likely scanned (image-based)
 */
export async function isPdfScanned(filePath) {
  try {
    const { text } = await extractTextFromPdf(filePath);
    const hasMinimalText = text.trim().length < 100; // Less than 100 chars = likely scanned
    return hasMinimalText;
  } catch {
    return true; // If we can't extract, assume scanned
  }
}

/**
 * Get conversion limitations
 */
export function getConversionLimitations() {
  return {
    maxFileSizeMB: MAX_PDF_SIZE_MB,
    maxPages: MAX_PAGES,
    limitations: [
      'Text-based PDFs only (no OCR for scanned documents)',
      'Complex layouts and multi-column formatting may not be preserved',
      'Images, charts, and graphics are not extracted',
      'Tables may lose formatting and require manual adjustment',
      'Font styles are simplified to standard fonts',
      'Headers, footers, and page numbers may not be preserved',
      'Hyperlinks may not be preserved'
    ],
    bestFor: [
      'Simple text documents (resumes, reports, essays)',
      'PDFs created from Word, Google Docs, or similar applications',
      'Documents with basic formatting (bold, italic, paragraphs)',
      'Text-heavy documents without complex layouts'
    ],
    notSuitableFor: [
      'Scanned documents or photos of documents',
      'Complex multi-column layouts',
      'Forms with fillable fields',
      'Documents with embedded multimedia',
      'Password-protected or encrypted PDFs'
    ]
  };
}

export default {
  convertPdfToDocx,
  validatePdfFile,
  isPdfScanned,
  getConversionLimitations,
  MAX_PDF_SIZE_MB,
  MAX_PAGES
};
