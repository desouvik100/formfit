/**
 * Pure-JS Binary DPI Metadata Embedder for JPEG (APP0 JFIF) and PNG (pHYs)
 * Ensures Android exports created by ImageManipulator / Canvas carry real DPI headers
 * (e.g. 300 DPI / 600 DPI) required by visa, passport & exam upload portals.
 */

import * as FileSystem from 'expo-file-system/legacy';
import { readFileAsBase64, uint8ToBase64 } from './fileUtils';

const base64ToUint8 = (b64) => {
  const clean = (b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
};

// Precompute IEEE CRC-32 table for valid PNG pHYs chunks
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

/**
 * Patch or insert APP0 JFIF DPI density into JPEG bytes
 */
export const setJpegDpiBytes = (bytes, dpi = 300) => {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }
  const safeDpi = Math.max(36, Math.min(2400, Math.round(dpi || 300)));

  // Scan segments directly after SOI (offset 2) to check for existing APP0 JFIF
  let pos = 2;
  while (pos + 4 < bytes.length && bytes[pos] === 0xff) {
    const marker = bytes[pos + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
      pos += 2;
      continue;
    }
    const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
    if (segLen < 2 || pos + 2 + segLen > bytes.length) break;

    if (
      marker === 0xe0 &&
      segLen >= 16 &&
      bytes[pos + 4] === 0x4a && // 'J'
      bytes[pos + 5] === 0x46 && // 'F'
      bytes[pos + 6] === 0x49 && // 'I'
      bytes[pos + 7] === 0x46 && // 'F'
      bytes[pos + 8] === 0x00
    ) {
      const copy = new Uint8Array(bytes);
      copy[pos + 11] = 1; // units = pixels per inch
      copy[pos + 12] = (safeDpi >> 8) & 0xff;
      copy[pos + 13] = safeDpi & 0xff;
      copy[pos + 14] = (safeDpi >> 8) & 0xff;
      copy[pos + 15] = safeDpi & 0xff;
      return copy;
    }

    pos += 2 + segLen;
  }

  // Insert 18-byte JFIF APP0 header right after SOI (FF D8)
  const jfif = new Uint8Array([
    0xff, 0xe0,
    0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01,
    0x01, // units = inches
    (safeDpi >> 8) & 0xff, safeDpi & 0xff,
    (safeDpi >> 8) & 0xff, safeDpi & 0xff,
    0x00, 0x00,
  ]);
  const out = new Uint8Array(bytes.length + jfif.length);
  out.set(bytes.subarray(0, 2), 0);
  out.set(jfif, 2);
  out.set(bytes.subarray(2), 2 + jfif.length);
  return out;
};

/**
 * Patch or insert pHYs chunk into PNG bytes
 */
export const setPngDpiBytes = (bytes, dpi = 300) => {
  if (!bytes || bytes.length < 33 || bytes[0] !== 0x89 || bytes[1] !== 0x50) {
    return bytes;
  }
  const safeDpi = Math.max(36, Math.min(2400, Math.round(dpi || 300)));
  const ppm = Math.round(safeDpi / 0.0254);

  const physChunk = new Uint8Array(4 + 4 + 9 + 4); // length(4) + 'pHYs'(4) + data(9) + crc(4)
  physChunk[3] = 9;
  physChunk[4] = 0x70; // p
  physChunk[5] = 0x48; // H
  physChunk[6] = 0x59; // Y
  physChunk[7] = 0x73; // s
  physChunk[8] = (ppm >>> 24) & 0xff;
  physChunk[9] = (ppm >>> 16) & 0xff;
  physChunk[10] = (ppm >>> 8) & 0xff;
  physChunk[11] = ppm & 0xff;
  physChunk[12] = (ppm >>> 24) & 0xff;
  physChunk[13] = (ppm >>> 16) & 0xff;
  physChunk[14] = (ppm >>> 8) & 0xff;
  physChunk[15] = ppm & 0xff;
  physChunk[16] = 1; // unit specifier = meter

  const checkCrc = crc32(physChunk.subarray(4, 17));
  physChunk[17] = (checkCrc >>> 24) & 0xff;
  physChunk[18] = (checkCrc >>> 16) & 0xff;
  physChunk[19] = (checkCrc >>> 8) & 0xff;
  physChunk[20] = checkCrc & 0xff;

  // Rebuild PNG chunks replacing existing pHYs or placing right after IHDR
  const parts = [bytes.subarray(0, 8)];
  let pos = 8;
  let inserted = false;

  while (pos + 12 <= bytes.length) {
    const len =
      ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0;
    const totalChunk = 12 + len;
    if (pos + totalChunk > bytes.length) break;

    const type = String.fromCharCode(
      bytes[pos + 4],
      bytes[pos + 5],
      bytes[pos + 6],
      bytes[pos + 7]
    );

    if (type === 'pHYs') {
      pos += totalChunk;
      continue;
    }

    parts.push(bytes.subarray(pos, pos + totalChunk));
    if (type === 'IHDR' && !inserted) {
      parts.push(physChunk);
      inserted = true;
    }
    pos += totalChunk;
  }

  const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
};

/**
 * Write real DPI metadata directly into a local JPEG or PNG file URI
 */
export const embedImageDpiOnFile = async (fileUri, format = 'jpg', dpi = 300) => {
  if (!fileUri || !dpi) return fileUri;
  const normalized = (format || 'jpg').toLowerCase();
  if (normalized !== 'jpg' && normalized !== 'jpeg' && normalized !== 'png') {
    return fileUri;
  }

  try {
    const rawB64 = await readFileAsBase64(fileUri);
    const bytes = base64ToUint8(rawB64);
    const updated =
      normalized === 'png' ? setPngDpiBytes(bytes, dpi) : setJpegDpiBytes(bytes, dpi);

    await FileSystem.writeAsStringAsync(fileUri, uint8ToBase64(updated), {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch (err) {
    console.warn('DPI metadata embed skipped:', err?.message);
  }
  return fileUri;
};
