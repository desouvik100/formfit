// Prepare a developer build without printing or committing Firebase credentials.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const target = path.join(root, 'google-services.json');

function matches(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data.project_info?.project_id === 'docsahayak-78d8a' &&
      data.client.some(c => c.client_info?.android_client_info?.package_name === 'com.souvikde.docsahayak'
        && c.client_info.mobilesdk_app_id && c.api_key?.some(k => k.current_key));
  } catch { return false; }
}
function prepare() {
  if (!fs.existsSync(target)) {
    const folders = [root, path.join(os.homedir(), 'Downloads'), path.join(root, 'android', 'app')];
    const candidates = folders.flatMap(dir => fs.existsSync(dir) ? fs.readdirSync(dir)
      .filter(name => /^google-services( \(\d+\))?\.json$/i.test(name))
      .map(name => path.join(dir, name)).filter(matches) : []);
    if (!candidates.length) throw Error('No matching Android config. Save the DocSahayak download as frontend/google-services.json and retry.');
    if (candidates.some(file => !fs.readFileSync(file).equals(fs.readFileSync(candidates[0])))) {
      throw Error('Multiple different matching files. Place the current download at frontend/google-services.json and retry.');
    }
    fs.copyFileSync(candidates[0], target, fs.constants.COPYFILE_EXCL);
    console.log('Copied matching configuration to frontend/google-services.json.');
  }
  if (!matches(target)) throw Error('Existing frontend/google-services.json does not match DocSahayak. File left unchanged.');
  const expo = (...args) => execFileSync(process.execPath, [require.resolve('expo/bin/cli'), ...args],
    { cwd: root, stdio: 'inherit', env: { ...process.env, GOOGLE_SERVICES_JSON: './google-services.json' } });
  expo('prebuild', '--platform', 'android', '--no-install');
  const android = path.join(root, 'android');
  if (!fs.readFileSync(path.join(android, 'app/google-services.json')).equals(fs.readFileSync(target)) ||
      !fs.readFileSync(path.join(android, 'app/build.gradle'), 'utf8').includes('com.google.gms.google-services') ||
      !fs.readFileSync(path.join(android, 'build.gradle'), 'utf8').includes('com.google.gms:google-services')) {
    throw Error('Firebase prebuild verification failed. Android installation stopped.');
  }
  console.log('DocSahayak Android Firebase configuration verified.');
  if (process.argv.includes('--install')) expo('run:android');
}
try { prepare(); } catch (error) { console.error(error.message); process.exitCode = 1; }
