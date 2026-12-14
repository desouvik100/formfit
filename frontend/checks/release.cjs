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
    require: (id) => mocks[id],
    console,
    Date,
    AbortController,
    Uint8Array,
    Array,
    fetch: mocks.fetch,
    setTimeout: (...args) => setTimeout(...args).unref(),
    clearTimeout,
  });
  const mod = new vm.SourceTextModule(source, { context });
  await mod.link((id) => {
    const values = mocks[id] || {};
    return new vm.SyntheticModule(
      Object.keys(values),
      function () {
        for (const [key, value] of Object.entries(values)) this.setExport(key, value);
      },
      { context },
    );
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
    documentDirectory: 'local/',
    cacheDirectory: 'cache/',
    EncodingType: { Base64: 'base64' },
    writeAsStringAsync: async (path, data) => files.set(path, Buffer.from(data, 'base64')),
    getInfoAsync: async (path) => ({ exists: files.has(path), size: files.get(path)?.length }),
  };
  const engine = await service('pdfEngine', {
    'pdf-lib': { PDFDocument },
    'expo-file-system/legacy': fileSystem,
    '../utils/fileUtils': {
      ensureDirectoryExists: async () => {},
      deleteLocalFile() {},
      uint8ToBase64: (bytes) => Buffer.from(bytes).toString('base64'),
    },
    '../utils/unitConverter': { formatFileSize: String },
    fetch: async (path) => ({ arrayBuffer: async () => files.get(path) }),
  });
  const widths = async (path) =>
    (await PDFDocument.load(files.get(path))).getPages().map((p) => p.getWidth());
  const merged = await engine.mergePdfDocuments(['101', '205']);
  assert.ok(merged.uri.startsWith("cache/"));
  assert.deepEqual(await widths(merged.uri), [101, 205]);
  const split = await engine.splitPdfDocument({ pdfUri: merged.uri, pageIndices: [2] });
  assert.ok(split.uri.startsWith("cache/"));
  assert.deepEqual(await widths(split.uri), [205]);
  await assert.rejects(engine.writePdfToFile('empty', []), /empty/);
  files.set = () => {};
  await assert.rejects(engine.writePdfToFile('missing', [1]), /Incomplete/);
});

test('skip redundant image probes and stop when fixed dimensions cannot fit', async () => {
  let attempts = 0;
  const { compressImageToTarget } = await service('imageCompressor', {
    'expo-file-system/legacy': { getInfoAsync: async () => ({ size: 30000 }) },
    'expo-image-manipulator': {
      SaveFormat: { JPEG: 'jpg' },
      manipulateAsync: async (_, actions) => {
        assert.equal(actions.length, 0);
        return { uri: String(++attempts), width: 100, height: 200 };
      },
    },
    '../utils/unitConverter': { formatFileSize: String },
    '../utils/fileUtils': { deleteLocalFile: async () => {} },
    '../utils/imageMetadata': { embedImageDpiOnFile() {} },
  });
  const args = {
    sourceUri: 'in.jpg',
    dimensions: { width: 100, height: 200 },
    enforceMaxKBOnly: true,
    preserveDimensions: true,
  };
  assert.equal((await compressImageToTarget({ ...args, targetKB: 50 })).uri, 'in.jpg');
  assert.equal(attempts, 0);
  assert.equal((await compressImageToTarget({ ...args, targetKB: 20 })).achieved, false);
  assert.equal(attempts, 1);
});

test('only an earned reward starts the pass, and premium suppresses requests', async () => {
  let allowed = false,
    earn = false,
    starts = 0;
  const ads = await service('adService', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-constants': { default: {} },
    '@react-native-async-storage/async-storage': {
      default: { getItem: async () => null, setItem: async () => {} },
    },
    '../config/adConfig': { getAdUnitId: (key) => key },
    './analyticsService': { trackAdEvent() {} },
    'react-native-google-mobile-ads': {
      default: () => ({ initialize: async () => starts++ }),
      AdsConsent: {
        gatherConsent: async () => {},
        getConsentInfo: async () => ({ canRequestAds: allowed }),
      },
      AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
      BannerAdSize: {},
      AdEventType: { CLOSED: 'close', ERROR: 'error' },
      RewardedAdEventType: { LOADED: 'load', EARNED_REWARD: 'earn' },
      RewardedAd: {
        createForAdRequest() {
          const events = {};
          return {
            addAdEventListener(key, fn) {
              events[key] = fn;
              return () => delete events[key];
            },
            load() {
              events.load();
            },
            async show() {
              if (earn) events.earn();
              events.close();
            },
          };
        },
      },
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
  const confirm = async (url) =>
    (
      await service('confirmUpload', {
        'react-native': {
          Alert: {
            alert: (...args) => {
              prompt = args;
            },
          },
        },
        '../config/api': { BACKEND_URL: url },
      })
    ).confirmUpload;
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

test('output checks read JPEG and PNG bytes and reject a missed minimum or DPI', async () => {
  const units = await service('../utils/unitConverter', {});
  const checks = await service('../utils/formChecks', { './unitConverter': units });
  const metadata = await service('../utils/imageMetadata', {
    './fileUtils': { readFileAsBase64() {}, uint8ToBase64() {} },
  });
  const target = {
    width: 140,
    height: 60,
    unit: 'px',
    format: 'jpg',
    minSizeKB: 10,
    maxSizeKB: 20,
    dpi: 300,
  };
  const jpeg = new Uint8Array(12000);
  jpeg.set([255, 216, 255, 192, 0, 11, 8, 0, 60, 0, 140, 1, 1, 17, 0, 255, 218]);
  const actual = checks.inspectImage(metadata.setJpegDpiBytes(jpeg, 300));
  assert.ok(checks.checkOutput(target, actual).every((r) => r.ok));
  for (const change of [
    { sizeBytes: 10239 },
    { sizeBytes: 20481 },
    { width: 120 },
    { format: 'png' },
    { dpi: 72 },
  ]) {
    assert.ok(checks.checkOutput(target, { ...actual, ...change }).some((r) => !r.ok));
  }
  const png = fs.readFileSync(__dirname + '/../assets/favicon.png');
  const decoded = checks.inspectImage(metadata.setPngDpiBytes(png, 200));
  assert.equal(decoded.dpi, 200);
  assert.equal(decoded.width, png.readUInt32BE(16));
  for (const bad of [
    { width: 0 },
    { unit: 'metre' },
    { minSizeKB: 30 },
    { dpi: 900 },
    { height: 1e10 },
  ]) {
    assert.equal(checks.targetFor({ ...target, ...bad }), null);
  }
  const presets = await service('../config/examPresets', {});
  for (const p of presets.examPresets) {
    assert.ok(checks.targetFor(p));
    assert.match(p.source, /^https:\/\//);
  }
  assert.equal(checks.pageOrder('4, 2-1, 3', 4).join(','), '4,2,1,3');
  assert.equal(checks.pageOrder('2-99999999999', 4).length, 0);
  assert.equal(checks.pageOrder('x', 4).length, 0);
});

test('watermark and signature produce readable PDFs and leave input unchanged', async () => {
  const { markPdf } = await service('pdfMarks', { 'pdf-lib': require('pdf-lib') });
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.addPage();
  const bytes = await pdf.save();
  const marked = await markPdf(bytes, { text: 'COPY' });
  const result = await PDFDocument.load(marked);
  assert.equal(result.getPageCount(), 2);
  for (const page of result.getPages()) assert.ok(page.node.Contents());
  assert.equal((await PDFDocument.load(bytes)).getPage(0).node.Contents(), undefined);
  await assert.rejects(markPdf(bytes, { text: '' }));
  const signature = Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AD//Z',
    'base64',
  );
  const signed = await PDFDocument.load(await markPdf(bytes, { signature }));
  assert.equal(signed.getPage(0).node.Contents(), undefined);
  assert.ok(signed.getPage(1).node.Contents());
});

test('cold starts share one probe and reuse a successful response', async () => {
  let calls = 0;
  const { warmup } = await service('warmup', {
    '../config/api': {
      BACKEND_URL: 'https://example.org',
      API_ENDPOINTS: { HEALTH: 'https://example.org/health' },
    },
    fetch: async (url, options) => {
      calls++;
      assert.equal(options.body, undefined);
      return { ok: true, json: async () => ({ success: true }) };
    },
  });
  assert.deepEqual(await Promise.all([warmup(), warmup()]), [true, true]);
  assert.ok(await warmup());
  assert.equal(calls, 1);
});

test('queue caps pending jobs and continues in order after an error', async () => {
  const { createQueue } = await import('../../src/services/conversionQueue.mjs');
  const queue = createQueue(2),
    log = [];
  const a = queue.enqueue(async () => {
    log.push(1);
    await Promise.resolve();
    log.push(2);
    throw Error('failed');
  });
  const b = queue.enqueue(() => log.push(3));
  assert.throws(() => queue.enqueue(() => {}), /busy/);
  await assert.rejects(a);
  await b;
  assert.deepEqual(log, [1, 2, 3]);
  assert.equal(queue.full, false);
});

test('expired, inactive, mismatched and simulated entitlements cannot unlock paid features', async () => {
  const { usableEntitlement, validatePlayResponse } = await service('../utils/entitlements', {});
  const item = {
    isPremium: true,
    purchaseToken: 'test',
    productId: 'a',
    productType: 'subs',
    verifiedAt: Date.now(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    isActive: true,
    verified: true,
  };
  assert.equal(usableEntitlement(item), true);
  for (const change of [
    { simulated: true },
    { expiresAt: null },
    { verifiedAt: 0 },
    { purchaseToken: '' },
  ])
    assert.equal(usableEntitlement({ ...item, ...change }), false);
  assert.equal(validatePlayResponse({ success: true, data: item }, 'a', 'subs'), item.expiresAt);
  for (const change of [
    { productId: 'b' },
    { isActive: false },
    { expiresAt: null },
    { verified: false },
  ])
    assert.throws(() =>
      validatePlayResponse({ success: true, data: { ...item, ...change } }, 'a', 'subs'),
    );
});

test('cancelling during a native encode removes only the temporary output', async () => {
  let stopped = false;
  const removed = [];
  const { compressImageToTarget } = await service('imageCompressor', {
    'expo-file-system/legacy': { getInfoAsync: async () => ({ size: 80000 }) },
    'expo-image-manipulator': {
      SaveFormat: { JPEG: 'jpg' },
      manipulateAsync: async () => {
        stopped = true;
        return { uri: 'temp.jpg', width: 100, height: 200 };
      },
    },
    '../utils/unitConverter': { formatFileSize: String },
    '../utils/fileUtils': { deleteLocalFile: async uri => removed.push(uri) },
    '../utils/imageMetadata': { embedImageDpiOnFile() {} },
  });
  await assert.rejects(compressImageToTarget({
    sourceUri: 'original.jpg', dimensions: {width: 100, height: 200},
    targetKB: 20, shouldCancel: () => stopped,
  }), /cancelled/);
  assert.deepEqual(removed, ['temp.jpg']);
});

test('operator endpoints are disabled by default and reject missing credentials', async () => {
  const {metricsAccess} = await import('../../src/middleware/metricsAccess.js');
  const original = process.env.FORMFIT_METRICS_TOKEN;
  try {
    delete process.env.FORMFIT_METRICS_TOKEN;
    const check = header => metricsAccess({get:()=>header}, {set(){}, sendStatus:v=>v}, ()=>200);
    assert.equal(check(''),404);
    process.env.FORMFIT_METRICS_TOKEN='x'.repeat(48);
    assert.equal(check(''),401);
    assert.equal(check('Bearer '+process.env.FORMFIT_METRICS_TOKEN),200);
  } finally {
    if (original===undefined) delete process.env.FORMFIT_METRICS_TOKEN;
    else process.env.FORMFIT_METRICS_TOKEN=original;
  }
});

const downloadService = (publishDownload, Version = 33) => service('downloads', {
  'react-native': { Platform: { OS: 'android', Version }, Alert: {}, Linking: {} },
  expo: { requireOptionalNativeModule: () => ({ publishDownload }) },
});
const exportItem = { fileName: 'test:photo.jpg', uri: 'file:///formfit_exports/img.jpg' };

test('share, private mode and legacy Android never write public copies', async () => {
  let calls = 0;
  const native = () => calls++;
  const api = await downloadService(native);
  assert.equal((await api.publishCopy(exportItem, false)).downloadStatus, 'private');
  assert.equal((await api.publishCopy({ ...exportItem, shareOnly: true })).downloadStatus, 'private');
  const legacy = await downloadService(native, 28);
  assert.equal((await legacy.publishCopy(exportItem)).downloadStatus, 'private');
  assert.equal(calls, 0);
});

test('download sanitizes names and coalesces overlapping requests', async () => {
  const writes = [];
  const api = await downloadService(async (...args) => {
    writes.push(args);
    return 'content://downloads/5';
  });
  const results = await Promise.all([api.publishCopy(exportItem), api.publishCopy(exportItem)]);
  assert.deepEqual(writes, [[exportItem.uri, 'test_photo.jpg']]);
  assert.equal(results[1].downloadUri, 'content://downloads/5');
  assert.match(api.batchLabel(results), /Downloads\/FormFit/);
});

test('failed downloads keep the app copy, report partial batches and allow retry', async () => {
  let attempts = 0;
  const api = await downloadService(async () => {
    if (!attempts++) throw Error('disk full');
    return 'content://downloads/6';
  });
  const failed = await api.publishCopy(exportItem);
  assert.equal(failed.downloadStatus, 'failed');
  assert.match(api.locationLabel(failed), /failed/);
  const retry = await api.publishCopy(exportItem);
  assert.match(api.batchLabel([failed, retry]), /1 of 2/);
  const stale = await downloadService(undefined);
  assert.equal((await stale.publishCopy(exportItem)).downloadStatus, 'failed');
});
