// Build a Play test bundle and optionally a standalone, locally signed QA APK.
const os = require('node:os');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const run = (bin, args, cwd) => execFileSync(bin, args, { cwd, stdio: 'inherit' });
const destination = path.join(root, 'dist', 'DocSahayak-test-unsigned.aab');
const withApk = process.argv.includes('--with-apk');
const apk = path.join(root, 'dist', 'DocSahayak.apk');
const win = process.platform === 'win32';
const cmd = process.env.ComSpec || 'cmd.exe';
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  (win && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
let signer;
if (withApk) {
  if (fs.existsSync(apk)) throw new Error('Move the previous DocSahayak.apk before rebuilding.');
  if (!sdk) throw new Error('Set ANDROID_HOME to your Android SDK folder.');
  process.env.ANDROID_HOME = sdk;
  const tools = path.join(sdk, 'build-tools');
  signer = fs.readdirSync(tools).filter(v => /^\d+\.\d+\.\d+$/.test(v))
    .sort((a,b) => b.localeCompare(a, 'en', {numeric:true}))
    .map(v => path.join(tools, v, 'lib', 'apksigner.jar')).find(v => fs.existsSync(v));
  if (!signer) throw new Error('Install Android SDK Build Tools in Android Studio.');
}
const temp = fs.mkdtempSync(path.join(path.dirname(root), 'ds-'));
try {
  if (fs.existsSync(destination)) throw new Error('Move the previous unsigned bundle before rebuilding.');
  const profile = require('../eas.json').build['play-test'];
  Object.assign(process.env, profile.env, { CI: '1', EXPO_NO_DOTENV: '1', NODE_ENV: 'production' });
  if (process.argv.includes('--offline-tools')) delete process.env.EXPO_PUBLIC_API_URL;
  const api = process.env.EXPO_PUBLIC_API_URL || '';
  if (!api) console.log('No API host configured. Word conversion tools will be hidden.');
  if (api && !/^https:\/\/[a-z0-9.-]+$/i.test(api)) throw new Error('Expected a plain HTTPS API origin.');
  for (const source of ['app', 'src', 'assets', 'modules', 'scripts', 'package.json', 'package-lock.json',
    'babel.config.js', 'app.json', 'app.config.js', 'eas.json', 'google-services.json']) {
    if (fs.existsSync(path.join(root, source))) {
      fs.cpSync(path.join(root, source), path.join(temp, source), {
        recursive: true,
        filter: src => !['build', '.gradle', '.cxx', 'node_modules'].includes(path.basename(src)),
      });
    }
  }
  if (win) run(cmd, ['/d', '/c', 'npm.cmd ci --include=dev'], temp);
  else run('npm', ['ci', '--include=dev'], temp);
  run(process.execPath, ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'android', '--no-install'], temp);
  const android = path.join(temp, 'android');
  const gradle = path.join(android, 'app', 'build.gradle');
  const original = fs.readFileSync(gradle, 'utf8');
  const patched = original.replace(/(\brelease\s*\{[^{}]*?signingConfig\s+)signingConfigs\.debug/, '$1null');
  if (patched === original) throw new Error('Unexpected release signing configuration. Check the generated Gradle file.');
  fs.writeFileSync(gradle, patched);
  const tasks = [':app:bundleRelease'];
  if (withApk) tasks.push(':app:assembleRelease');
  tasks.push('--max-workers=1', '--no-daemon', '--build-cache');
  if (win) run(cmd, ['/d', '/c', 'gradlew.bat ' + tasks.join(' ')], android);
  else run('./gradlew', tasks, android);
  const aab = path.join(android, 'app/build/outputs/bundle/release/app-release.aab');
  const entries = execFileSync('jar', ['tf', aab], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (!entries.includes('base/manifest/AndroidManifest.xml') || !entries.includes('base/assets/index.android.bundle') ||
      /^META-INF\/[^/]+\.(RSA|DSA|EC|SF)\r?$/im.test(entries)) throw new Error('Unexpected bundle contents or signature.');
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(aab, destination, fs.constants.COPYFILE_EXCL);
  console.log('Unsigned test bundle ready for private signing', destination);
  if (withApk) {
    const unsigned = path.join(android, 'app/build/outputs/apk/release/app-release-unsigned.apk');
    const list = execFileSync('jar', ['tf', unsigned], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    if (!list.includes('assets/index.android.bundle')) throw new Error('Missing offline JavaScript bundle.');
    // A separate local QA key keeps the Play upload key out of test builds.
    const dir = path.join(os.homedir(), '.android', 'docsahayak-qa');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const key = path.join(dir, 'test.p12');
    const password = path.join(dir, 'test.pass');
    if (!fs.existsSync(password) && !fs.existsSync(key))
      fs.writeFileSync(password, crypto.randomBytes(24).toString('hex'), {flag:'wx', mode:0o600});
    if (!fs.existsSync(key)) run('keytool', ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12',
      '-storepass:file', password, '-alias', 'qa', '-keyalg', 'RSA', '-keysize', '2048',
      '-validity', '3650', '-dname', 'CN=DocSahayak Local Test'], temp);
    const signed = path.join(temp, 'DocSahayak.apk');
    run('java', ['-jar', signer, 'sign', '--ks', key, '--ks-pass', 'file:' + password,
      '--ks-key-alias', 'qa', '--out', signed, unsigned], temp);
    run('java', ['-jar', signer, 'verify', '--verbose', signed], temp);
    fs.copyFileSync(signed, apk, fs.constants.COPYFILE_EXCL);
    console.log('Standalone APK for local testing only', apk);
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
