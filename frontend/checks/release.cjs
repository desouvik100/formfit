// Run with node --experimental-vm-modules --test checks/release.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { PDFDocument } = require('pdf-lib');

// Run production service code against small substitutes for native modules.
async function service(name, mocks) {
  const source = fs.readFileSync(__dirname + '/../src/services/' + name + '.js', 'utf8');
  const context = vm.createContext({
    require: id => mocks[id], console, Date, Uint8Array, Array, fetch: mocks.fetch,
    setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout,
  });
  const mod = new vm.SourceTextModule(source, { context });
  await mod.link(id => {
    const values = mocks[id] || {};
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await mod.evaluate();
  return mod.namespace;
}

test('merge and split preserve page order and reject failed writes', async () => {
  const files = new Map();
  for (const width of [101, 205]) {
    const pdf = await PDFDocument.create();
    pdf.addPage([width, 500]);
    files.set(String(width), await pdf.save());
  }
  const fileSystem = {
    documentDirectory: 'local/', EncodingType: { Base64: 'base64' },
    writeAsStringAsync: async (path, data) => files.set(path, Buffer.from(data, 'base64')),
    getInfoAsync: async path => ({ exists: files.has(path), size: files.get(path)?.length }),
  };
  const engine = await service('pdfEngine', {
    'pdf-lib': { PDFDocument },
    'expo-file-system/legacy': fileSystem,
    '../utils/fileUtils': { ensureDirectoryExists: async () => {}, deleteLocalFile() {},
      uint8ToBase64: bytes => Buffer.from(bytes).toString('base64') },
    '../utils/unitConverter': { formatFileSize: String },
    fetch: async path => ({ arrayBuffer: async () => files.get(path) }),
  });
  const widths = async path => (await PDFDocument.load(files.get(path))).getPages().map(p => p.getWidth());
  const merged = await engine.mergePdfDocuments(['101', '205']);
  assert.deepEqual(await widths(merged.uri), [101, 205]);
  const split = await engine.splitPdfDocument({ pdfUri: merged.uri, pageIndices: [2] });
  assert.deepEqual(await widths(split.uri), [205]);
  await assert.rejects(engine.writePdfToFile('empty', []), /empty/);
  files.set = () => {};
  await assert.rejects(engine.writePdfToFile('missing', [1]), /Incomplete/);
});

test('skip redundant image probes and stop when fixed dimensions cannot fit', async () => {
  let attempts = 0;
  const { compressImageToTarget } = await service('imageCompressor', {
    'expo-file-system/legacy': { getInfoAsync: async () => ({ size: 30000 }) },
    'expo-image-manipulator': { SaveFormat: { JPEG: 'jpg' },
      manipulateAsync: async (_, actions) => {
        assert.equal(actions.length, 0);
        return { uri: String(++attempts), width: 100, height: 200 };
      } },
    '../utils/unitConverter': { formatFileSize: String },
    '../utils/fileUtils': { deleteLocalFile: async () => {} },
    '../utils/imageMetadata': { embedImageDpiOnFile() {} },
  });
  const args = { sourceUri: 'in.jpg', dimensions: { width: 100, height: 200 },
    enforceMaxKBOnly: true, preserveDimensions: true };
  assert.equal((await compressImageToTarget({ ...args, targetKB: 50 })).uri, 'in.jpg');
  assert.equal(attempts, 0);
  assert.equal((await compressImageToTarget({ ...args, targetKB: 20 })).achieved, false);
  assert.equal(attempts, 1);
});

test('only an earned reward starts the pass, and premium suppresses requests', async () => {
  let allowed = false, earn = false, starts = 0;
  const ads = await service('adService', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-constants': { default: {} },
    '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => {} } },
    '../config/adConfig': { getAdUnitId: key => key },
    'react-native-google-mobile-ads': {
      default: () => ({ initialize: async () => starts++ }),
      AdsConsent: { gatherConsent: async () => {}, getConsentInfo: async () => ({ canRequestAds: allowed }) },
      AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
      BannerAdSize: {}, AdEventType: { CLOSED: 'close', ERROR: 'error' },
      RewardedAdEventType: { LOADED: 'load', EARNED_REWARD: 'earn' },
      RewardedAd: { createForAdRequest() {
        const events = {};
        return {
          addAdEventListener(key, fn) { events[key] = fn; return () => delete events[key]; },
          load() { events.load(); },
          async show() { if (earn) events.earn(); events.close(); },
        };
      } },
    },
  });
  await ads.setFreeTier(false);
  await ads.setFreeTier(true);
  assert.equal(starts, 0);
  assert.equal(ads.getBanner(), null);
  allowed = true;
  await ads.setFreeTier(true);
  assert.equal(ads.getBanner().id, 'banner');
  assert.equal((await ads.showRewardedAd()).rewarded, false);
  assert.equal(ads.getTempAdFreeRemainingMinutes(), 0);
  earn = true;
  assert.equal((await ads.showRewardedAd()).rewarded, true);
  assert.equal(ads.hasSessionFeatureUnlock('dpi_600'), true);
  assert.equal(ads.getBanner(), null);
  assert.equal(ads.getTempAdFreeRemainingMinutes(), 60);
  await ads.setFreeTier(false);
  assert.equal(ads.hasRewardedAds(), false);
});

test('production configuration rejects missing and sample publisher IDs', () => {
  const configure = require('../app.config.js');
  const config = require('../app.json').expo;
  process.env.FORMFIT_LIVE_ADS = 'false';
  assert.equal(configure({ config }).extra.admob.live, false);
  process.env.FORMFIT_LIVE_ADS = 'true';
  delete process.env.ADMOB_ANDROID_APP_ID;
  assert.throws(() => configure({ config }), /Live ads/);
  process.env.ADMOB_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
  assert.throws(() => configure({ config }), /Live ads/);
});

test('cancel and missing server never authorize a document upload', async () => {
  let prompt;
  const confirm = async url => (await service('confirmUpload', {
    'react-native': { Alert: { alert: (...args) => { prompt = args; } } },
    '../config/api': { BACKEND_URL: url },
  })).confirmUpload;
  assert.equal((await confirm(''))('file.pdf'), false);
  const ask = await confirm('https://example.org');
  const cancelled = ask('file.pdf');
  assert.match(prompt[1], /example.org/);
  prompt[2][0].onPress();
  assert.equal(await cancelled, false);
  const accepted = ask('file.pdf');
  prompt[2][1].onPress();
  assert.equal(await accepted, true);
});
