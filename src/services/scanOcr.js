import { execFile } from 'node:child_process';
import path from 'node:path';

// One raster at a time per server process. Keep page pixels in memory only.
let busy = false;
function run(tool, args, deadline, input) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error('OCR timed out');
  return new Promise((resolve, reject) => {
    const child = execFile(tool, args, {
      encoding: 'buffer', maxBuffer: 5 * 1024 * 1024,
      timeout: Math.min(remaining, 30000), killSignal: 'SIGKILL',
      env: { PATH: process.env.PATH, OMP_THREAD_LIMIT: '1' }
    }, (error, stdout) => {
      // Never propagate command lines, paths or document diagnostics to clients.
      if (error) reject(new Error(error.killed ? 'OCR timed out' : 'OCR unavailable'));
      else resolve(stdout);
    });
    child.stdin.on('error', () => reject(new Error('OCR unavailable')));
    child.stdin.end(input);
  });
}

export async function readScan(file, page, deadline) {
  if (busy) throw new Error('OCR busy');
  busy = true;
  try {
    const n = String(page);
    const pixels = await run('pdftoppm', [
      '-f', n, '-l', n, '-singlefile', '-scale-to', '2000', '-gray', path.resolve(file)
    ], deadline);
    // Poppler emits binary PGM. Ignore entirely white separator pages.
    const header = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(pixels.toString('ascii', 0, 64));
    if (!header || pixels.length !== header[0].length + Number(header[1]) * Number(header[2])) {
      throw new Error('OCR unavailable');
    }
    const raster = pixels.subarray(header[0].length);
    if (raster.every(value => value === 255)) return '';
    const args = ['stdin', 'stdout', '-l', 'eng+ben+hin'];
    const recognize = async options => {
      const output = await run('tesseract', [...args, ...options], deadline, pixels);
      const text = output.toString('utf8').trim();
      return /[\p{L}\p{N}]/u.test(text) ? text : '';
    };
    const text = await recognize([]);
    if (text) return text;

    // Retry faint or scattered print with full contrast and sparse text detection.
    let low = 255, high = 0;
    for (const value of raster) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    if (high > low) {
      const scale = 255 / (high - low);
      for (let i = 0; i < raster.length; i++) raster[i] = Math.round((raster[i] - low) * scale);
      const sparse = await recognize(['--psm', '11']);
      if (sparse) return sparse;
    }

    // Preserve the original page in colour when there is no editable text.
    const data = await run('pdftoppm', [
      '-f', n, '-l', n, '-singlefile', '-scale-to', '1600', '-jpeg', path.resolve(file)
    ], deadline);
    if (data[0] !== 255 || data[1] !== 216) throw new Error('OCR unavailable');
    const ratio = Math.min(620 / header[1], 860 / header[2]);
    return { data, page, transformation: {
      width: Math.max(1, Math.round(header[1] * ratio)),
      height: Math.max(1, Math.round(header[2] * ratio))
    } };
  } finally {
    busy = false;
  }
}
