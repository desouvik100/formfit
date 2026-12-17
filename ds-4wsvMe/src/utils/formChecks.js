import { toPixels } from './unitConverter';

export function targetFor(p) {
  if (
    !['cm', 'mm', 'in', 'inch', 'px'].includes(p.unit) ||
    !['jpg', 'png'].includes(p.format || 'jpg')
  )
    return null;
  const width = toPixels(p.width, p.unit, p.dpi);
  const height = toPixels(p.height, p.unit, p.dpi);
  if (
    ![p.width, p.height, p.dpi, p.minSizeKB, p.maxSizeKB].every(Number.isFinite) ||
    !Number.isInteger(p.dpi) ||
    p.dpi < 36 ||
    p.dpi > 600 ||
    width < 1 ||
    height < 1 ||
    width > 6000 ||
    height > 6000 ||
    width * height > 12000000 ||
    p.minSizeKB < 0 ||
    p.maxSizeKB < 1 ||
    p.minSizeKB > p.maxSizeKB ||
    p.maxSizeKB > 10000
  )
    return null;
  return { width, height };
}

// Inspect encoded bytes instead of trusting the requested settings or file extension.
export function inspectImage(bytes) {
  const word = (i) => (bytes[i] << 8) | bytes[i + 1];
  const long = (i) => word(i) * 65536 + word(i + 2);
  const info = { sizeBytes: bytes.length };
  if (long(0) === 0x89504e47 && long(4) === 0x0d0a1a0a && long(12) === 0x49484452) {
    Object.assign(info, { format: 'png', width: long(16), height: long(20) });
    for (let i = 8; i + 12 <= bytes.length;) {
      const length = long(i);
      if (i + length + 12 > bytes.length) break;
      if (
        long(i + 4) === 0x70485973 &&
        length === 9 &&
        bytes[i + 16] === 1 &&
        long(i + 8) === long(i + 12)
      )
        info.dpi = Math.round(long(i + 8) * 0.0254);
      i += 12 + length;
    }
  } else if (word(0) === 0xffd8) {
    info.format = 'jpg';
    for (let i = 2; i + 4 <= bytes.length && bytes[i] === 255;) {
      const marker = bytes[i + 1],
        length = word(i + 2);
      if (marker === 0xda || marker === 0xd9 || length < 2 || i + 2 + length > bytes.length) break;
      if (
        marker === 0xe0 &&
        length >= 16 &&
        long(i + 4) === 0x4a464946 &&
        bytes[i + 11] === 1 &&
        word(i + 12) === word(i + 14)
      )
        info.dpi = word(i + 12);
      if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8) {
        info.width = word(i + 7);
        info.height = word(i + 5);
      }
      i += length + 2;
    }
  }
  return info;
}

export function checkOutput(p, actual) {
  const target = targetFor(p);
  if (!target) throw new Error('Check size, dimensions, units and DPI.');
  const size = actual.sizeBytes;
  return [
    {
      key: 'size',
      value: (size / 1024).toFixed(2) + ' KB',
      ok: size > 0 && size >= p.minSizeKB * 1024 && size <= p.maxSizeKB * 1024,
    },
    {
      key: 'pixels',
      value: (actual.width || '?') + ' × ' + (actual.height || '?') + ' px',
      ok: actual.width === target.width && actual.height === target.height,
    },
    {
      key: 'format',
      value: actual.format?.toUpperCase() || '?',
      ok: actual.format === (p.format || 'jpg'),
    },
    { key: 'density', value: (actual.dpi || '?') + ' DPI', ok: actual.dpi === p.dpi },
  ];
}

export function pageOrder(text, total) {
  const pages = new Set();
  let budget = total * 2;
  for (const token of text.trim().split(/[,;\s]+/)) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(token);
    if (!match) return [];
    const start = Number(match[1]),
      end = Number(match[2] || match[1]);
    if (
      Math.min(start, end) < 1 ||
      Math.max(start, end) > total ||
      (budget -= Math.abs(start - end) + 1) < 0
    )
      return [];
    const step = end >= start ? 1 : -1;
    for (let i = start; i !== end + step; i += step) pages.add(i);
  }
  return Array.from(pages);
}
