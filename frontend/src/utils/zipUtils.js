/**
 * Pure-JS ZIP Reader & Writer for DocSahayak
 * Uses pako for RFC 1951 deflate/inflate so DOCX inspection and multi-image ZIP exports
 * run 100% on-device with no server uploads or extra native binaries.
 */

import pako from 'pako';

// Precomputed IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export const crc32 = (bytes) => {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

export const uint8ToBase64 = (bytes) => {
  const chunks = [];
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  if (typeof btoa === 'function') {
    return btoa(chunks.join(''));
  }
  return Buffer.from(bytes).toString('base64');
};

export const base64ToUint8 = (base64) => {
  const clean = (base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
};

const utf8Decode = (bytes) => {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  return Buffer.from(bytes).toString('utf8');
};

const utf8Encode = (str) => {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  return new Uint8Array(Buffer.from(str, 'utf8'));
};

const readUint16LE = (bytes, offset) =>
  bytes[offset] | (bytes[offset + 1] << 8);

const readUint32LE = (bytes, offset) =>
  (bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)) >>>
  0;

const writeUint16LE = (view, offset, val) => {
  view[offset] = val & 0xff;
  view[offset + 1] = (val >>> 8) & 0xff;
};

const writeUint32LE = (view, offset, val) => {
  view[offset] = val & 0xff;
  view[offset + 1] = (val >>> 8) & 0xff;
  view[offset + 2] = (val >>> 16) & 0xff;
  view[offset + 3] = (val >>> 24) & 0xff;
};

const createZipError = (code, message) => {
  const err = new Error(message);
  err.code = code;
  return err;
};

/**
 * Parse a ZIP byte array into a lazy Map of archive entries.
 */
export const readZipArchive = (zipBytes) => {
  if (!(zipBytes instanceof Uint8Array)) {
    throw createZipError('ZIP_CORRUPTED', 'Invalid binary input for ZIP archive.');
  }
  if (zipBytes.length < 22) {
    throw createZipError('ZIP_CORRUPTED', 'The file is empty or truncated.');
  }

  // Locate End of Central Directory (PK\x05\x06) scanning backwards
  const minSearch = Math.max(0, zipBytes.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= minSearch; i--) {
    if (
      zipBytes[i] === 0x50 &&
      zipBytes[i + 1] === 0x4b &&
      zipBytes[i + 2] === 0x05 &&
      zipBytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset < 0) {
    throw createZipError('ZIP_CORRUPTED', 'This file is damaged or not a valid archive.');
  }

  const totalEntries = readUint16LE(zipBytes, eocdOffset + 10);
  const cdSize = readUint32LE(zipBytes, eocdOffset + 12);
  const cdOffset = readUint32LE(zipBytes, eocdOffset + 16);

  if (cdOffset + cdSize > zipBytes.length) {
    throw createZipError('ZIP_CORRUPTED', 'Archive directory table is truncated or corrupted.');
  }

  if (totalEntries > 4096) throw createZipError('ZIP_TOO_LARGE', 'Too many files to preview.');
  let remaining = 32 * 1024 * 1024;
  const entries = new Map();
  let ptr = cdOffset;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (ptr + 46 > zipBytes.length) {
      throw createZipError('ZIP_CORRUPTED', 'Unexpected end of archive directory.');
    }
    if (
      zipBytes[ptr] !== 0x50 ||
      zipBytes[ptr + 1] !== 0x4b ||
      zipBytes[ptr + 2] !== 0x01 ||
      zipBytes[ptr + 3] !== 0x02
    ) {
      throw createZipError('ZIP_CORRUPTED', 'Invalid central directory entry in archive.');
    }

    const flags = readUint16LE(zipBytes, ptr + 8);
    const method = readUint16LE(zipBytes, ptr + 10);
    const checksum = readUint32LE(zipBytes, ptr + 16);
    const compressedSize = readUint32LE(zipBytes, ptr + 20);
    const uncompressedSize = readUint32LE(zipBytes, ptr + 24);
    const nameLen = readUint16LE(zipBytes, ptr + 28);
    const extraLen = readUint16LE(zipBytes, ptr + 30);
    const commentLen = readUint16LE(zipBytes, ptr + 32);
    const localHeaderOffset = readUint32LE(zipBytes, ptr + 42);

    const fileName = utf8Decode(zipBytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!fileName || fileName.endsWith('/')) continue;

    if (flags & 0x01) {
      throw createZipError(
        'ZIP_ENCRYPTED',
        'This file is password-protected and cannot be opened without removing its password first.'
      );
    }

    const normalizedName = fileName.replace(/\\/g, '/').replace(/^\/+/, '');
    let cachedBytes = null;

    const getBytes = () => {
      if (cachedBytes) return cachedBytes;
      if (localHeaderOffset + 30 > zipBytes.length) {
        throw createZipError('ZIP_CORRUPTED', `Corrupted entry offset for "${normalizedName}".`);
      }
      if (
        zipBytes[localHeaderOffset] !== 0x50 ||
        zipBytes[localHeaderOffset + 1] !== 0x4b ||
        zipBytes[localHeaderOffset + 2] !== 0x03 ||
        zipBytes[localHeaderOffset + 3] !== 0x04
      ) {
        throw createZipError('ZIP_CORRUPTED', `Invalid local file header for "${normalizedName}".`);
      }

      const lfhNameLen = readUint16LE(zipBytes, localHeaderOffset + 26);
      const lfhExtraLen = readUint16LE(zipBytes, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const dataEnd = dataStart + compressedSize;

      if (dataEnd > zipBytes.length) {
        throw createZipError('ZIP_CORRUPTED', `Truncated file data for "${normalizedName}".`);
      }

      if (uncompressedSize > remaining || uncompressedSize > 16 * 1024 * 1024) {
        throw createZipError('ZIP_TOO_LARGE', 'Document too large to preview on this device.');
      }
      const slice = zipBytes.subarray(dataStart, dataEnd);
      if (method === 0) {
        cachedBytes = slice;
      } else if (method === 8) {
        try {
          // Enforce the declared size during inflation, even for inconsistent headers.
          const output = new Uint8Array(uncompressedSize);
          const inflater = new pako.Inflate({ raw: true, chunkSize: 65536 });
          let written = 0;
          inflater.onData = chunk => {
            output.set(chunk, written);
            written += chunk.length;
          };
          inflater.push(slice, true);
          if (inflater.err || !inflater.ended || written !== uncompressedSize) throw new Error('Invalid length');
          cachedBytes = output;
        } catch {
          throw createZipError('ZIP_CORRUPTED', `Failed to decompress "${normalizedName}".`);
        }
      } else {
        throw createZipError(
          'ZIP_UNSUPPORTED_METHOD',
          `Unsupported compression method (${method}) in "${normalizedName}".`
        );
      }
      if (cachedBytes.length !== uncompressedSize || crc32(cachedBytes) !== checksum) {
        cachedBytes = null;
        throw createZipError('ZIP_CORRUPTED', 'Document integrity check failed.');
      }
      remaining -= uncompressedSize;
      return cachedBytes;
    };

    const getText = () => utf8Decode(getBytes());

    entries.set(normalizedName, {
      fileName: normalizedName,
      method,
      compressedSize,
      uncompressedSize,
      getBytes,
      getText,
    });
  }

  return {
    entries,
    has: (name) => entries.has(name.replace(/^\/+/, '')),
    get: (name) => entries.get(name.replace(/^\/+/, '')) || null,
    listFiles: () => Array.from(entries.keys()),
  };
};

/**
 * Package files into a standard uncompressed/deflated ZIP archive Uint8Array.
 * Defaults to Store (method 0) for compressed images (jpg/png) and Deflate (8) for text/raw.
 */
export const createZipArchive = (files = []) => {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const item of files) {
    const cleanName = String(item.name || `file_${localParts.length + 1}`).replace(/^\/+/, '');
    const nameBytes = utf8Encode(cleanName);
    const rawData =
      typeof item.data === 'string'
        ? utf8Encode(item.data)
        : item.data instanceof Uint8Array
        ? item.data
        : new Uint8Array(item.data || []);

    const ext = cleanName.split('.').pop()?.toLowerCase() || '';
    const alreadyCompressed = ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'zip' || ext === 'webp';

    let method = 0;
    let payload = rawData;
    if (!alreadyCompressed && rawData.length > 64) {
      const deflated = pako.deflateRaw(rawData);
      if (deflated.length < rawData.length) {
        method = 8;
        payload = deflated;
      }
    }

    const checksum = crc32(rawData);

    // Local File Header (30 bytes + fileName)
    const lfh = new Uint8Array(30 + nameBytes.length);
    lfh[0] = 0x50;
    lfh[1] = 0x4b;
    lfh[2] = 0x03;
    lfh[3] = 0x04;
    writeUint16LE(lfh, 4, 20); // version needed: 2.0
    writeUint16LE(lfh, 6, 0x0800); // UTF-8 filename flag
    writeUint16LE(lfh, 8, method);
    writeUint16LE(lfh, 10, dosTime);
    writeUint16LE(lfh, 12, dosDate);
    writeUint32LE(lfh, 14, checksum);
    writeUint32LE(lfh, 18, payload.length);
    writeUint32LE(lfh, 22, rawData.length);
    writeUint16LE(lfh, 26, nameBytes.length);
    writeUint16LE(lfh, 28, 0);
    lfh.set(nameBytes, 30);

    // Central Directory Header (46 bytes + fileName)
    const cdh = new Uint8Array(46 + nameBytes.length);
    cdh[0] = 0x50;
    cdh[1] = 0x4b;
    cdh[2] = 0x01;
    cdh[3] = 0x02;
    writeUint16LE(cdh, 4, 20); // version made by
    writeUint16LE(cdh, 6, 20); // version needed
    writeUint16LE(cdh, 8, 0x0800); // UTF-8
    writeUint16LE(cdh, 10, method);
    writeUint16LE(cdh, 12, dosTime);
    writeUint16LE(cdh, 14, dosDate);
    writeUint32LE(cdh, 16, checksum);
    writeUint32LE(cdh, 20, payload.length);
    writeUint32LE(cdh, 24, rawData.length);
    writeUint16LE(cdh, 28, nameBytes.length);
    writeUint16LE(cdh, 30, 0);
    writeUint16LE(cdh, 32, 0);
    writeUint16LE(cdh, 34, 0);
    writeUint16LE(cdh, 36, 0);
    writeUint32LE(cdh, 38, 0);
    writeUint32LE(cdh, 42, offset);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, payload);
    cdParts.push(cdh);
    offset += lfh.length + payload.length;
  }

  let cdTotalSize = 0;
  for (const part of cdParts) cdTotalSize += part.length;

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22);
  eocd[0] = 0x50;
  eocd[1] = 0x4b;
  eocd[2] = 0x05;
  eocd[3] = 0x06;
  writeUint16LE(eocd, 4, 0);
  writeUint16LE(eocd, 6, 0);
  writeUint16LE(eocd, 8, files.length);
  writeUint16LE(eocd, 10, files.length);
  writeUint32LE(eocd, 12, cdTotalSize);
  writeUint32LE(eocd, 16, offset);
  writeUint16LE(eocd, 20, 0);

  const totalBytes = offset + cdTotalSize + eocd.length;
  const output = new Uint8Array(totalBytes);
  let writePos = 0;

  for (const part of localParts) {
    output.set(part, writePos);
    writePos += part.length;
  }
  for (const part of cdParts) {
    output.set(part, writePos);
    writePos += part.length;
  }
  output.set(eocd, writePos);

  return output;
};
