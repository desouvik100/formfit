/**
 * FormFit PDF Studio Engine
 * Pure offline document processing: Image-to-PDF, N-Up Printable Passport Sheets, PDF Merge, Split, Inspect.
 * ZERO server upload - 100% device memory execution.
 */

import * as Print from 'expo-print';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { PDFDocument } from 'pdf-lib';
import { formatFileSize } from '../utils/unitConverter';
import {
  ensureDirectoryExists,
  uint8ToBase64,
  deleteLocalFile,
} from '../utils/fileUtils';

const readFileBytesOrBase64 = async (uri) => {
  try {
    const response = await fetch(uri);
    const buffer = await response.arrayBuffer();
    if (buffer && buffer.byteLength > 0) {
      return new Uint8Array(buffer);
    }
  } catch {}

  try {
    if (FileSystem && FileSystem.readAsStringAsync) {
      const b64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return b64;
    }
  } catch {}

  try {
    const { File: ExpoFile } = require('expo-file-system');
    if (ExpoFile) {
      const f = new ExpoFile(uri);
      return await f.bytes();
    }
  } catch {}

  throw new Error('Unable to read selected PDF file into memory.');
};

const writePdfToFile = async (destUri, uint8Bytes, base64String) => {
  try {
    if (FileSystem && FileSystem.writeAsStringAsync) {
      await FileSystem.writeAsStringAsync(destUri, base64String, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return destUri;
    }
  } catch {}

  try {
    const { File: ExpoFile } = require('expo-file-system');
    if (ExpoFile) {
      const f = new ExpoFile(destUri);
      await f.write(uint8Bytes);
      return destUri;
    }
  } catch {}

  return destUri;
};

/**
 * Pick one or multiple PDFs from local device
 */
export const pickPdfFiles = async (allowMultiple = true) => {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    multiple: allowMultiple,
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return [];
  }

  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.name,
    sizeBytes: asset.size || 0,
    sizeFormatted: formatFileSize(asset.size || 0),
  }));
};

/**
 * Convert image URI safely to scaled base64 data URI for PDF HTML embedding
 * (Pre-scales huge camera images to max 1650px width to avoid Android WebView OOM crashes)
 */
const prepareImageDataUri = async (imgInput, compressQuality = 0.85, maxEdgePx = 1650) => {
  const imgUri = typeof imgInput === 'string' ? imgInput : imgInput.uri;
  const actions = [];

  if (typeof imgInput === 'object' && imgInput.width && imgInput.width > maxEdgePx) {
    actions.push({ resize: { width: maxEdgePx } });
  } else if (typeof imgInput === 'string') {
    try {
      const probe = await ImageManipulator.manipulateAsync(imgUri, [], {
        compress: 1.0,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      if (probe.width > maxEdgePx) {
        actions.push({ resize: { width: maxEdgePx } });
      }
      if (probe.uri && probe.uri !== imgUri) {
        deleteLocalFile(probe.uri).catch(() => {});
      }
    } catch {}
  }

  const optimized = await ImageManipulator.manipulateAsync(imgUri, actions, {
    compress: compressQuality,
    format: ImageManipulator.SaveFormat.JPEG,
  });

  let base64;
  try {
    base64 = await FileSystem.readAsStringAsync(optimized.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    const bytes = await readFileBytesOrBase64(optimized.uri);
    base64 = typeof bytes === 'string' ? bytes : uint8ToBase64(bytes);
  }

  if (optimized.uri !== imgUri) {
    deleteLocalFile(optimized.uri).catch(() => {});
  }

  return `data:image/jpeg;base64,${base64}`;
};

/**
 * Convert single or multiple images into a clean PDF document
 */
export const convertImagesToPdf = async ({
  images = [],
  pageSize = 'A4',
  orientation = 'portrait',
  marginMm = 10,
  compressQuality = 0.85,
  onProgress = null,
}) => {
  if (!images || images.length === 0) {
    throw new Error('At least one image is required to generate a PDF.');
  }

  const isLandscape = orientation === 'landscape';
  const baseWidthMm = pageSize === 'Letter' ? 215.9 : 210;
  const baseHeightMm = pageSize === 'Letter' ? 279.4 : 297;
  const pageWidth = isLandscape ? baseHeightMm : baseWidthMm;
  const pageHeight = isLandscape ? baseWidthMm : baseHeightMm;

  const processedImages = [];
  for (let i = 0; i < images.length; i++) {
    if (onProgress) onProgress(i + 1, images.length);
    const dataUri = await prepareImageDataUri(images[i], compressQuality);
    processedImages.push(dataUri);
  }

  const pagesHtml = processedImages
    .map(
      (dataUri, index) => `
      <div class="page" style="page-break-after: ${index === processedImages.length - 1 ? 'auto' : 'always'};">
        <div class="image-wrapper">
          <img src="${dataUri}" />
        </div>
      </div>
    `
    )
    .join('\n');

  const fullHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: ${pageWidth}mm ${pageHeight}mm; margin: 0; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { background-color: #ffffff; font-family: sans-serif; }
          .page {
            width: ${pageWidth}mm;
            height: ${pageHeight}mm;
            padding: ${marginMm}mm;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
          }
          .image-wrapper {
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          img { max-width: 100%; max-height: 100%; object-fit: contain; }
        </style>
      </head>
      <body>${pagesHtml}</body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({
    html: fullHtml,
    width: Math.round(pageWidth * 2.83465),
    height: Math.round(pageHeight * 2.83465),
  });

  let fileSizeBytes = 0;
  try {
    const fileInfo = await FileSystem.getInfoAsync(uri);
    fileSizeBytes = fileInfo.size || 0;
  } catch {}

  return {
    uri,
    pageCount: images.length,
    sizeBytes: fileSizeBytes,
    sizeFormatted: formatFileSize(fileSizeBytes),
    pageSize,
    orientation,
  };
};

/**
 * Generate a SINGLE printable N-Up sheet (4, 6, or 8 exact-mm passport photos on ONE A4 or 4×6 page)
 */
export const generatePassportPrintSheet = async ({
  photoUri,
  widthCm = 3.5,
  heightCm = 4.5,
  copies = 8,
  paperSize = 'A4', // 'A4' (210x297mm) | '4x6' (152.4x101.6mm landscape or 101.6x152.4mm)
}) => {
  if (!photoUri) {
    throw new Error('Passport photo URI is required.');
  }

  const dataUri = await prepareImageDataUri(photoUri, 0.96, 1200);
  const photoWidthMm = Number((widthCm * 10).toFixed(1));
  const photoHeightMm = Number((heightCm * 10).toFixed(1));

  // Choose optimal sheet dimensions so N copies fit cleanly on 1 printable page
  const use4x6 = paperSize === '4x6' && copies <= 6;
  const pageWidthMm = use4x6 ? 152.4 : 210;
  const pageHeightMm = use4x6 ? 101.6 : 297;

  const tiles = Array.from({ length: copies })
    .map(
      () => `
      <div class="tile">
        <img src="${dataUri}" />
      </div>
    `
    )
    .join('\n');

  const fullHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: ${pageWidthMm}mm ${pageHeightMm}mm; margin: 0; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { background: #ffffff; }
          .sheet {
            width: ${pageWidthMm}mm;
            height: ${pageHeightMm}mm;
            padding: 8mm;
            display: flex;
            flex-wrap: wrap;
            align-content: flex-start;
            justify-content: center;
            gap: 4mm;
          }
          .tile {
            width: ${photoWidthMm}mm;
            height: ${photoHeightMm}mm;
            border: 0.35pt dashed #CBD5E1;
            overflow: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #ffffff;
          }
          .tile img {
            width: 100%;
            height: 100%;
            object-fit: cover;
          }
        </style>
      </head>
      <body>
        <div class="sheet">${tiles}</div>
      </body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({
    html: fullHtml,
    width: Math.round(pageWidthMm * 2.83465),
    height: Math.round(pageHeightMm * 2.83465),
  });

  let fileSizeBytes = 0;
  try {
    const fileInfo = await FileSystem.getInfoAsync(uri);
    fileSizeBytes = fileInfo.size || 0;
  } catch {}

  return {
    uri,
    pageCount: 1,
    copies,
    paperSize: use4x6 ? '4×6 in' : 'A4',
    sizeBytes: fileSizeBytes,
    sizeFormatted: formatFileSize(fileSizeBytes),
  };
};

/**
 * Merge multiple PDF files into one combined document
 */
export const mergePdfDocuments = async (pdfUris = []) => {
  if (!pdfUris || pdfUris.length < 2) {
    throw new Error('Please select at least 2 PDF files to merge.');
  }

  const mergedDoc = await PDFDocument.create();

  for (let i = 0; i < pdfUris.length; i++) {
    const uri = typeof pdfUris[i] === 'string' ? pdfUris[i] : pdfUris[i].uri;
    const fileData = await readFileBytesOrBase64(uri);
    const sourcePdf = await PDFDocument.load(fileData, { ignoreEncryption: true });
    const copiedPages = await mergedDoc.copyPages(sourcePdf, sourcePdf.getPageIndices());
    copiedPages.forEach((page) => mergedDoc.addPage(page));
  }

  const mergedBytes = await mergedDoc.save();
  const mergedBase64 = await mergedDoc.saveAsBase64({ dataUri: false });

  await ensureDirectoryExists();
  const outputFileName = `formfit_merged_${Date.now()}.pdf`;
  const destUri = `${FileSystem.documentDirectory}formfit_exports/${outputFileName}`;

  await writePdfToFile(destUri, mergedBytes, mergedBase64);

  let fileSizeBytes = mergedBytes.byteLength || 0;
  try {
    const fileInfo = await FileSystem.getInfoAsync(destUri);
    if (fileInfo.size) fileSizeBytes = fileInfo.size;
  } catch {}

  return {
    uri: destUri,
    fileName: outputFileName,
    pageCount: mergedDoc.getPageCount(),
    sizeBytes: fileSizeBytes,
    sizeFormatted: formatFileSize(fileSizeBytes),
  };
};

/**
 * Split a PDF file by extracting selected page indices (1-indexed input)
 */
export const splitPdfDocument = async ({ pdfUri, pageIndices = [] }) => {
  if (!pdfUri) {
    throw new Error('Source PDF URI is required.');
  }

  const fileData = await readFileBytesOrBase64(pdfUri);
  const sourcePdf = await PDFDocument.load(fileData, { ignoreEncryption: true });
  const totalPages = sourcePdf.getPageCount();

  if (pageIndices.length === 0) {
    throw new Error('Please specify at least one page to extract.');
  }

  const zeroIndexed = pageIndices
    .map((p) => p - 1)
    .filter((idx) => idx >= 0 && idx < totalPages);

  if (zeroIndexed.length === 0) {
    throw new Error(`Invalid page range. Document only contains ${totalPages} pages.`);
  }

  const extractedDoc = await PDFDocument.create();
  const copiedPages = await extractedDoc.copyPages(sourcePdf, zeroIndexed);
  copiedPages.forEach((page) => extractedDoc.addPage(page));

  const extractedBytes = await extractedDoc.save();
  const outputBase64 = await extractedDoc.saveAsBase64({ dataUri: false });

  await ensureDirectoryExists();
  const outputFileName = `formfit_split_${Date.now()}.pdf`;
  const destUri = `${FileSystem.documentDirectory}formfit_exports/${outputFileName}`;

  await writePdfToFile(destUri, extractedBytes, outputBase64);

  let fileSizeBytes = extractedBytes.byteLength || 0;
  try {
    const fileInfo = await FileSystem.getInfoAsync(destUri);
    if (fileInfo.size) fileSizeBytes = fileInfo.size;
  } catch {}

  return {
    uri: destUri,
    fileName: outputFileName,
    pageCount: extractedDoc.getPageCount(),
    totalOriginalPages: totalPages,
    sizeBytes: fileSizeBytes,
    sizeFormatted: formatFileSize(fileSizeBytes),
  };
};

const detectPaperFormat = (widthMm, heightMm) => {
  const minDim = Math.min(widthMm, heightMm);
  const maxDim = Math.max(widthMm, heightMm);
  if (Math.abs(minDim - 210) <= 6 && Math.abs(maxDim - 297) <= 6) return 'A4';
  if (Math.abs(minDim - 215.9) <= 6 && Math.abs(maxDim - 279.4) <= 6) return 'Letter';
  if (Math.abs(minDim - 101.6) <= 5 && Math.abs(maxDim - 152.4) <= 5) return '4×6 Photo';
  if (Math.abs(minDim - 148) <= 5 && Math.abs(maxDim - 210) <= 5) return 'A5';
  return 'Custom';
};

/**
 * Inspect PDF document (page count, page size, per-page breakdown, metadata, disk size)
 */
export const inspectPdfDocument = async (pdfUri) => {
  try {
    const fileData = await readFileBytesOrBase64(pdfUri);
    const doc = await PDFDocument.load(fileData, { ignoreEncryption: true });
    const count = doc.getPageCount();

    const pages = [];
    for (let i = 0; i < Math.min(count, 200); i++) {
      const dims = doc.getPage(i).getSize();
      const widthPt = Math.round(dims.width);
      const heightPt = Math.round(dims.height);
      const widthMm = Number((dims.width / 2.83465).toFixed(1));
      const heightMm = Number((dims.height / 2.83465).toFixed(1));
      const orientation = widthPt > heightPt ? 'Landscape' : 'Portrait';
      const paperFormat = detectPaperFormat(widthMm, heightMm);
      pages.push({
        pageNumber: i + 1,
        widthPt,
        heightPt,
        widthMm,
        heightMm,
        orientation,
        paperFormat,
      });
    }

    let pageSizeLabel = 'Standard PDF';
    if (pages.length > 0) {
      const p0 = pages[0];
      pageSizeLabel =
        p0.paperFormat !== 'Custom'
          ? `${p0.paperFormat} ${p0.orientation} (${p0.widthMm} × ${p0.heightMm} mm)`
          : `${p0.widthPt} × ${p0.heightPt} pt`;
    }

    let title = '';
    let creator = '';
    try {
      title = doc.getTitle() || '';
      creator = doc.getCreator() || doc.getProducer() || '';
    } catch {}

    let sizeBytes = 0;
    try {
      const info = await FileSystem.getInfoAsync(pdfUri);
      sizeBytes = info.size || 0;
    } catch {}

    return {
      pageCount: count,
      pageSizeLabel,
      pages,
      title,
      creator,
      sizeBytes,
      sizeFormatted: formatFileSize(sizeBytes),
    };
  } catch (error) {
    console.warn('Could not inspect PDF:', error);
    return {
      pageCount: 1,
      pageSizeLabel: 'PDF Document',
      pages: [],
      title: '',
      creator: '',
      sizeBytes: 0,
      sizeFormatted: '0 B',
    };
  }
};
