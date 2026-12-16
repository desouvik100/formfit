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
    if (pixels.subarray(header[0].length).every(value => value === 255)) return '';
    const result = await run('tesseract', ['stdin', 'stdout', '-l', 'eng+ben+hin'], deadline, pixels);
    const text = result.toString('utf8').trim();
    if (!text) throw new Error('Unreadable scanned page ' + n);
    return text;
  } finally {
    busy = false;
  }
}
