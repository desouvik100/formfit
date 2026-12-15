// Make an unsigned Play test AAB in an isolated copy. Keep signing keys outside this project.
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const run = (bin, args, cwd) => execFileSync(bin, args, { cwd, stdio: 'inherit' });
const destination = path.join(root, 'dist', 'DocSahayak-test-unsigned.aab');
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
  const win = process.platform === 'win32';
  const cmd = process.env.ComSpec || 'cmd.exe';
  if (win) run(cmd, ['/d', '/c', 'npm.cmd ci --include=dev'], temp);
  else run('npm', ['ci', '--include=dev'], temp);
  run(process.execPath, ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'android', '--no-install'], temp);
  const android = path.join(temp, 'android');
  const gradle = path.join(android, 'app', 'build.gradle');
  const original = fs.readFileSync(gradle, 'utf8');
  const patched = original.replace(/(\brelease\s*\{[^{}]*?signingConfig\s+)signingConfigs\.debug/, '$1null');
  if (patched === original) throw new Error('Unexpected release signing configuration. Check the generated Gradle file.');
  fs.writeFileSync(gradle, patched);
  if (win) run(cmd, ['/d', '/c', 'gradlew.bat :app:bundleRelease --max-workers=2 --no-daemon'], android);
  else run('./gradlew', [':app:bundleRelease', '--max-workers=2', '--no-daemon'], android);
  const aab = path.join(android, 'app/build/outputs/bundle/release/app-release.aab');
  const entries = execFileSync('jar', ['tf', aab], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (!entries.includes('base/manifest/AndroidManifest.xml') || !entries.includes('base/assets/index.android.bundle') ||
      /^META-INF\/[^/]+\.(RSA|DSA|EC|SF)\r?$/im.test(entries)) throw new Error('Unexpected bundle contents or signature.');
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(aab, destination, fs.constants.COPYFILE_EXCL);
  console.log('Unsigned test bundle ready for private signing', destination);
} finally {
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
