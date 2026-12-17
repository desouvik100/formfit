// Run from frontend with one Android phone connected. Uses raw bytes on Windows.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');

async function capture() {
  const adb = (...args) => execFileSync('adb', args, { maxBuffer: 32 * 1024 * 1024 });
  const dir = path.resolve('play-captures', String(Date.now()));
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (adb('get-state').toString().trim() !== 'device') throw new Error('Connect one authorised phone.');
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, page] of [
      ['01-home', 'Home'], ['02-photo', 'Photo with a sample picture'],
      ['03-pdf', 'PDF with two sample images'], ['04-files', 'My files with sample exports'],
    ]) {
      await prompt.question('Open ' + page + '. Hide personal data and notifications, then press Enter. ');
      const focus = adb('shell', 'dumpsys', 'window').toString();
      if (!/mCurrentFocus=.*com\.souvikde\.docsahayak\//.test(focus)) throw new Error('DocSahayak must be in front.');
      const png = adb('exec-out', 'screencap', '-p');
      if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid capture.');
      fs.writeFileSync(path.join(dir, name + '.png'), png, { flag: 'wx' });
    }
    console.log('Review each image before uploading. Folder', dir);
  } finally { prompt.close(); }
}
capture().catch(error => { console.error(error.message); process.exitCode = 1; });
