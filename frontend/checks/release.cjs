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
    __DEV__: mocks.dev ?? false,
    require: (id) => mocks[id],
    process: { env: mocks.env || {} },
    console,
    Date,
    AbortController,
    Uint8Array,
    TextDecoder,
    TextEncoder,
    Array,
    fetch: mocks.fetch,
    setTimeout: (...args) => setTimeout(...args).unref(),
    clearTimeout,
  });
  const moduleFor = (id) => {
    const values = mocks[id] || {};
    return new vm.SyntheticModule(
      Object.keys(values),
      function () {
        for (const [key, value] of Object.entries(values)) this.setExport(key, value);
      },
      { context },
    );
  };
  const mod = new vm.SourceTextModule(source, {
    context,
    async importModuleDynamically(id) {
      const dependency = moduleFor(id);
      await dependency.link(moduleFor);
      await dependency.evaluate();
      return dependency;
    },
  });
  await mod.link(moduleFor);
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
  const info = await engine.inspectPdfDocument(merged.uri);
  assert.equal(info.pageCount, 2);
  assert.equal(info.pages[1].widthPt, 205);
  await assert.rejects(engine.splitPdfDocument({ pdfUri: merged.uri, pageIndices: [1, 3] }), /Invalid page/);
  const split = await engine.splitPdfDocument({ pdfUri: merged.uri, pageIndices: [2] });
  assert.ok(split.uri.startsWith("cache/"));
  assert.deepEqual(await widths(split.uri), [205]);
  await assert.rejects(engine.writePdfToFile('empty', []), /empty/);
  files.set('oversized', { length: 51 * 1024 * 1024 });
  await assert.rejects(engine.mergePdfDocuments(['101','oversized']), /50 MB/);
  await assert.rejects(engine.inspectPdfDocument('oversized', { maxBytes: 25 * 1024 * 1024 }), /25 MB/);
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
  let deferred, shows = 0;
  const ads = await service('adService', {
    'react-native': { AppState: { currentState: 'active' }, Platform: { OS: 'android' } },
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
      BannerAdSize: { BANNER: 'compact', ANCHORED_ADAPTIVE_BANNER: 'adaptive' },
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
              if (deferred) deferred = events.load;
              else events.load();
            },
            async show() {
              shows++;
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
  assert.equal(ads.getBanner().size, 'adaptive');
  assert.equal(ads.getBanner(true).size, 'compact');
  for (const path of ['/photo', '/pdf', '/studio/pdf-merge', '/studio/signature']) {
    assert.equal(ads.canOfferToolAd(path, false, false), true);
    assert.equal(ads.canOfferToolAd(path, true, false), false);
    assert.equal(ads.canOfferToolAd(path, false, true), false);
  }
  for (const path of ['/', '/settings', '/files', '/premium', '/feedback', '/policies', '/studio/toolbox', '/studio/pdf-viewer']) {
    assert.equal(ads.canOfferToolAd(path, false, false), false);
  }
  assert.equal(shows, 0);
  deferred = true;
  const controller = new AbortController();
  const pending = ads.showRewardedAd(controller.signal);
  controller.abort();
  assert.equal((await pending).cancelled, true);
  await deferred();
  assert.equal(shows, 0);
  deferred = null;
  assert.equal((await ads.showRewardedAd()).rewarded, false);
  assert.equal(ads.getTempAdFreeRemainingMinutes(), 0);
  earn = true;
  assert.equal((await ads.showRewardedAd()).rewarded, true);
  assert.equal(ads.hasSessionFeatureUnlock('dpi_600'), true);
  assert.equal(ads.getBanner(), null);
  assert.equal(ads.getTempAdFreeRemainingMinutes(), 60);
  assert.equal(ads.getBanner(true), null);
  assert.equal(ads.canOfferToolAd('/photo', false, false), false);
  assert.equal((await ads.showRewardedAd()).unavailable, true);
  assert.equal(shows, 2);
  await ads.setFreeTier(false);
  assert.equal(ads.hasRewardedAds(), false);
});

test('production configuration rejects missing and sample publisher IDs', t => {
  for (const key of ['DOCSAHAYAK_LIVE_ADS', 'ADMOB_ANDROID_APP_ID']) {
    const value = process.env[key];
    t.after(() => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
  const configure = require('../app.config.js');
  const config = require('../app.json').expo;
  process.env.DOCSAHAYAK_LIVE_ADS = 'false';
  assert.equal(configure({ config }).extra.admob.live, false);
  process.env.DOCSAHAYAK_LIVE_ADS = 'true';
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
  const original = process.env.DOCSAHAYAK_METRICS_TOKEN;
  try {
    delete process.env.DOCSAHAYAK_METRICS_TOKEN;
    const check = header => metricsAccess({get:()=>header}, {set(){}, sendStatus:v=>v}, ()=>200);
    assert.equal(check(''),404);
    process.env.DOCSAHAYAK_METRICS_TOKEN='x'.repeat(48);
    assert.equal(check(''),401);
    assert.equal(check('Bearer '+process.env.DOCSAHAYAK_METRICS_TOKEN),200);
  } finally {
    if (original===undefined) delete process.env.DOCSAHAYAK_METRICS_TOKEN;
    else process.env.DOCSAHAYAK_METRICS_TOKEN=original;
  }
});

const downloadService = (publishDownload, Version = 33) => service('downloads', {
  'react-native': { Platform: { OS: 'android', Version }, Alert: {}, Linking: {} },
  expo: { requireOptionalNativeModule: () => ({ publishDownload }) },
});
const exportItem = { fileName: 'test:photo.jpg', uri: 'file:///docsahayak_exports/img.jpg' };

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
  assert.match(api.batchLabel(results), /Downloads\/DocSahayak/);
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

test('email uses the public inbox, encodes the draft and falls back to sharing', async () => {
  let url, actions, shared;
  const api = await service('support', {
    'expo-constants': { default: {} },
    'react-native': {
      Linking: { openURL: async link => { url = link; throw Error('no mail app'); } },
      Share: { share: async data => { shared = data; } },
      Alert: { alert: (title, text, buttons) => { actions = buttons; } },
    },
  });
  await api.emailFeedback('Get help', 'Photo & PDF? #1');
  assert.ok(url.startsWith('mailto:desouvik0000@gmail.com?'));
  assert.equal(new URL(url).searchParams.get('body'), 'Photo & PDF? #1');
  assert.equal(shared, undefined);
  await actions[1].onPress();
  assert.match(shared.message, /Photo & PDF/);
  await api.shareApp();
  assert.doesNotMatch(shared.message, /play.google.com/);
});

test('only matching recurring base prices can launch checkout and pending orders never unlock', async () => {
  let callback, state = 'pending';
  const productId = 'docsahayak_premium_monthly';
  const phase = { billingPeriod: 'P1M', recurrenceMode: 1, formattedPrice: '₹55' };
  const offer = { pricingPhasesAndroid: { pricingPhaseList: [phase] }, offerTokenAndroid: 'test' };
  const catalog = [{ id: productId, subscriptionOffers: [offer] }];
  const billing = await service('billingService', {
    env: { EXPO_PUBLIC_PLAY_CHECKOUT: 'true' },
    'expo-constants': { default: {} },
    'react-native': { Platform: { OS: 'android' } },
    'react-native-iap': {
      initConnection: async () => true, fetchProducts: async () => catalog,
      purchaseUpdatedListener: fn => { callback = fn; },
      purchaseErrorListener: () => {},
      requestPurchase: async () => callback({ productId, purchaseToken: 'test', purchaseState: state }),
      getAvailablePurchases: async () => [{ productId, purchaseToken: 'test', purchaseState: state }],
    },
  });
  const [plan] = await billing.fetchStoreCatalog();
  assert.equal(plan.localizedPrice, '₹55');
  await assert.rejects(billing.launchPlayPurchase(plan), /pending/);
  state = 'purchased';
  assert.equal((await billing.queryOwnedPlayPurchases())[0].purchaseToken, 'test');
  assert.equal((await billing.launchPlayPurchase(plan)).productId, productId);
  phase.billingPeriod = 'P1Y';
  assert.equal(billing.storePlans(catalog).length, 0);
  phase.billingPeriod = 'P1M';
  offer.pricingPhasesAndroid.pricingPhaseList.push(phase);
  assert.equal(billing.storePlans(catalog).length, 0);
});

test('server validates the exact subscription, retries acknowledgement and rechecks revoked access', async () => {
  const productId = 'docsahayak_premium_yearly';
  const packageName = 'com.souvikde.docsahayak';
  const order = { purchaseToken: 'fake-token-123', productId, packageName, productType: 'subs' };
  const line = { productId, expiryTime: new Date(Date.now() + 3600000).toISOString() };
  const sub = { subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', lineItems: [line] };
  let acknowledgements = 0, stored;
  const purchases = {
    subscriptionsv2: { get: async () => ({ data: sub }) },
    subscriptions: { acknowledge: async () => { if (!acknowledgements++) throw Error('offline'); } },
  };
  const model = {
    findOneAndUpdate: async (_, update) => (stored = { ...update.$set, save: async () => {} }),
    updateOne: async () => { if (stored) stored.isActive = false; },
    findActiveVerification: async () => stored?.isActive ? stored : null,
  };
  const server = await service('../../../src/services/premiumService', {
    crypto: { default: require('node:crypto') },
    '../models/PurchaseVerification.js': { default: model },
    '../config/logger.js': { logger: { info() {}, warn() {}, error() {} } },
    '../config/environment.js': { config: {
      googlePlay: { packageName, privateKey: 'fake', isConfigured: true },
      features: { premiumVerificationEnabled: true },
    } },
    '../config/database.js': { isDatabaseHealthy: () => true },
    '../utils/errorTypes.js': { InvalidPurchaseError: class extends Error {}, DatabaseError: class extends Error {},
      FeatureDisabledError: class extends Error {}, ExternalAPIError: class extends Error {} },
    '../utils/constants.js': { GOOGLE_PLAY_PURCHASE_STATES: { PURCHASED: 0 }, TTL_PERIODS: { PURCHASE_VERIFICATION_DAYS: 30 } },
    googleapis: { google: { auth: { JWT: class {} }, androidpublisher: () => ({ purchases }) } },
  });
  await assert.rejects(server.verifyPurchase({ ...order, productId: 'something_else' }));
  await assert.rejects(server.verifyPurchase({ ...order, productId: 'docsahayak_premium_monthly' }));
  await assert.rejects(server.verifyPurchase({ ...order, productType: 'inapp' }));
  await assert.rejects(server.verifyPurchase(order), /confirm payment/);
  assert.equal(stored.isActive, false);
  assert.equal((await server.verifyPurchase(order)).isActive, true);
  sub.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
  sub.subscriptionState = 'SUBSCRIPTION_STATE_CANCELED';
  assert.equal((await server.verifyPurchase(order)).isActive, true);
  assert.equal(acknowledgements, 2);
  sub.subscriptionState = 'SUBSCRIPTION_STATE_ON_HOLD';
  await assert.rejects(server.verifyPurchase(order));
  assert.equal(stored.isActive, false);
  sub.subscriptionState = 'SUBSCRIPTION_STATE_ACTIVE';
  line.expiryTime = new Date(0).toISOString();
  await assert.rejects(server.verifyPurchase(order));
});

test('a sleeping server retries only verification, never a second checkout', async () => {
  const { verifyWithRetry } = await service('purchaseRecovery', {});
  let attempts = 0;
  const delays = [];
  const result = await verifyWithRetry(async () => {
    attempts++;
    if (attempts === 1) throw Error('timeout');
    if (attempts === 2) return { status: 503, json: async () => { throw Error('loading page'); } };
    return { ok: true, json: async () => ({ success: true }) };
  }, async ms => delays.push(ms));
  assert.equal(result.success, true);
  assert.deepEqual(delays, [1500, 4000]);
});

test('only an explicit Play rejection invalidates a cached token', async () => {
  const { verifyWithRetry } = await service('purchaseRecovery', {});
  for (const [status, code] of [[400,'INVALID_PURCHASE'],[400,'VALIDATION_ERROR'],[429,'RATE_LIMIT_EXCEEDED'],[503,'DATABASE_ERROR']]) {
    let attempts = 0;
    await assert.rejects(verifyWithRetry(async () => {
      attempts++;
      return { status, json: async () => ({ code }) };
    }, async () => {}), error => !!error.revoked === (code === 'INVALID_PURCHASE'));
    assert.equal(attempts, status === 503 ? 3 : 1);
  }
});

test('cleanup covers older app exports, including duplicate names, and preserves downloads and recent work', async () => {
  const root = 'file:///app/docsahayak_exports/';
  const items = Array.from({length: 65}, (_, i) => ({ uri: root + i, fileName: 'same.pdf' }));
  const files = new Set([...items.map(f => f.uri), 'file:///Downloads/DocSahayak/0', 'cache/ds_upload_123.pdf', 'cache/ds_fast_123.jpg', 'cache/photo.jpg']);
  const api = await service('localStorage', { 'expo-file-system/legacy': {
    documentDirectory: 'file:///app/', cacheDirectory: 'cache/',
    readDirectoryAsync: async dir => [...files].filter(f => f.startsWith(dir)).map(f => f.slice(dir.length)),
    getInfoAsync: async uri => ({ exists: files.has(uri), size: 100, modificationTime: uri.includes('fast') ? Date.now()/1000 : 1 }),
    deleteAsync: async uri => files.delete(uri),
  } });
  assert.equal(api.distinctFiles([...items, items[0]]).length, 65);
  await assert.rejects(api.clearAppExports('file:///Downloads/'));
  assert.equal(await api.clearAppExports(root), true);
  assert.equal(await api.clearOldCache(), 100);
  assert.deepEqual([...files], ['file:///Downloads/DocSahayak/0', 'cache/ds_fast_123.jpg', 'cache/photo.jpg']);
});

test('DocSahayak release identity matches Expo, Android tools and Play products', () => {
  const { expo } = require('../app.json');
  const appId = 'com.souvikde.docsahayak';
  assert.equal(expo.name, 'DocSahayak');
  assert.equal(expo.scheme, 'docsahayak');
  assert.equal(expo.android.package, appId);
  assert.equal(expo.ios.bundleIdentifier, appId);
  const moduleConfig = require('../modules/docsahayak/expo-module.config.json');
  const nativeClass = appId + '.tools.DocSahayakToolsModule';
  assert.deepEqual(moduleConfig.android.modules, [nativeClass]);
  const kotlin = fs.readFileSync(__dirname + '/../modules/docsahayak/android/src/main/java/' +
    nativeClass.replaceAll('.', '/') + '.kt', 'utf8');
  assert.ok(kotlin.includes('package ' + appId + '.tools'));
  assert.ok(kotlin.includes('Name("DocSahayakTools")'));
  for (const file of ['../src/services/billingService.js', '../../src/config/appConfig.js',
    '../../src/services/premiumService.js']) {
    const source = fs.readFileSync(__dirname + '/' + file, 'utf8');
    for (const plan of ['monthly', 'yearly']) {
      assert.ok(source.includes('docsahayak_premium_' + plan), file + ' missing ' + plan);
    }
  }
});

test('Firebase prebuild accepts only the DocSahayak Android client', () => {
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ds-config-'));
  const file = path.join(dir, 'fixture.json');
  const original = process.env.GOOGLE_SERVICES_JSON;
  const live = process.env.DOCSAHAYAK_LIVE_ADS;
  const configure = () => require('../app.config.js')({ config: structuredClone(require('../app.json').expo) });
  const save = (project, pkg) => fs.writeFileSync(file, JSON.stringify({
    project_info: { project_id: project },
    client: [{ client_info: { mobilesdk_app_id: 'example', android_client_info: { package_name: pkg } },
      api_key: [{ current_key: 'fixture' }] }],
  }));
  try {
    process.env.DOCSAHAYAK_LIVE_ADS = 'false';
    process.env.GOOGLE_SERVICES_JSON = file;
    save('wrong', 'com.souvikde.docsahayak');
    assert.throws(configure, /Download google-services/);
    save('docsahayak-78d8a', 'wrong');
    assert.throws(configure, /Download google-services/);
    save('docsahayak-78d8a', 'com.souvikde.docsahayak');
    assert.equal(configure().android.googleServicesFile, file);
  } finally {
    if (live === undefined) delete process.env.DOCSAHAYAK_LIVE_ADS;
    else process.env.DOCSAHAYAK_LIVE_ADS = live;
    if (original === undefined) delete process.env.GOOGLE_SERVICES_JSON;
    else process.env.GOOGLE_SERVICES_JSON = original;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AdMob release units match the native app and published seller, with test IDs in debug', async t => {
  const profiles = require('../eas.json').build;
  const configure = require('../app.config.js');
  for (const key of Object.keys({ ...profiles.production.env, ...profiles['play-test'].env })) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  for (const name of ['production', 'development', 'preview', 'play-test']) {
    Object.assign(process.env, profiles[name].env);
    const config = configure({ config: structuredClone(require('../app.json').expo) });
    const native = config.plugins.find(item => item[0] === 'react-native-google-mobile-ads')[1];
    const live = name === 'production';
    assert.equal(config.extra.admob.live, live);
    assert.equal(native.androidAppId, live ? profiles.production.env.ADMOB_ANDROID_APP_ID : 'ca-app-pub-3940256099942544~3347511713');
    for (const dev of [true, false]) {
      const ads = await service('../config/adConfig', { dev, 'expo-constants': { default: { expoConfig: config } } });
      for (const type of ['banner', 'rewarded']) {
        const id = ads.getAdUnitId(type);
        if (dev) assert.ok(id.startsWith('ca-app-pub-3940256099942544/'));
        else assert.equal(id, live ? profiles.production.env['EXPO_PUBLIC_ADMOB_' + type.toUpperCase() + '_ID'] : null);
      }
    }
  }
  const pub = profiles.production.env.ADMOB_ANDROID_APP_ID.split('~')[0].slice('ca-app-'.length);
  assert.equal(fs.readFileSync(__dirname + '/../../website/app-ads.txt', 'utf8').trim(),
    'google.com, ' + pub + ', DIRECT, f08c47fec0942fa0');
});

test('Play testing produces a store bundle with live ads, checkout and public links disabled', () => {
  const profile = require('../eas.json').build['play-test'];
  assert.equal(profile.distribution, 'store');
  assert.equal(profile.android.buildType, 'app-bundle');
  assert.equal(profile.environment, 'preview');
  for (const key of ['DOCSAHAYAK_LIVE_ADS', 'EXPO_PUBLIC_PLAY_CHECKOUT', 'EXPO_PUBLIC_PLAY_LISTED']) {
    assert.equal(profile.env[key], 'false');
  }
});

test('print layout respects portrait bounds, image order and sheet capacity', async () => {
  const prints = [], edits = [], deleted = [];
  let printSize = 500;
  const engine = await service('pdfEngine', {
    'pdf-lib': { PDFDocument },
    'react-native': { Image: { getSize: (_, done) => done(900, 3000) } },
    'expo-image-manipulator': {
      SaveFormat: { JPEG: 'jpg' },
      manipulateAsync: async (uri, actions) => {
        edits.push(actions);
        return { uri: uri + '-optimized' };
      },
    },
    'expo-file-system/legacy': {
      EncodingType: { Base64: 'base64' },
      readAsStringAsync: async uri => Buffer.from(uri).toString('base64'),
      getInfoAsync: async () => ({ size: printSize }),
    },
    'expo-print': { printToFileAsync: async job => {
      prints.push(job);
      return { uri: 'output.pdf' };
    } },
    '../utils/fileUtils': {
      deleteLocalFile: async uri => deleted.push(uri),
      uint8ToBase64: String,
    },
    '../utils/unitConverter': { formatFileSize: String },
  });
  await assert.rejects(engine.convertImagesToPdf({}), /At least one/);
  const output = await engine.convertImagesToPdf({
    images: ['a', { uri: 'b', width: 800, height: 600 }], orientation: 'landscape',
  });
  assert.equal(output.pageCount, 2);
  assert.equal(edits.length, 2);
  assert.equal(edits[0][0].resize.height, 1650);
  assert.equal(edits[1].length, 0);
  assert.equal(deleted.length, 2);
  assert.ok(prints[0].width > prints[0].height);
  const positions = deleted.map(uri => prints[0].html.indexOf(Buffer.from(uri).toString('base64')));
  assert.ok(positions[0] >= 0 && positions[1] > positions[0]);
  const sheet = { photoUri: 'a', copies: 6, paperSize: '4x6' };
  await engine.generatePassportPrintSheet(sheet);
  assert.equal(prints[1].html.match(/class="tile"/g).length, 6);
  assert.match(prints[1].html, /padding: 3mm/);
  await assert.rejects(engine.generatePassportPrintSheet({ ...sheet, widthCm: 5.1, heightCm: 5.1 }), /do not fit/);
  assert.equal(prints.length, 2);
  printSize = 0;
  await assert.rejects(engine.convertImagesToPdf({ images: ['a'] }), /storage/);
  assert.equal(deleted.at(-1), 'output.pdf');
});

test('Android module ships startup rules into regenerated release projects', () => {
  const root = __dirname + '/../modules/docsahayak/android/';
  assert.match(fs.readFileSync(root + 'build.gradle', 'utf8'), /consumerProguardFiles ['"]consumer-rules\.pro/);
  const rules = fs.readFileSync(root + 'consumer-rules.pro', 'utf8').split(/\r?\n/);
  for (const target of ['androidx.work.impl.WorkDatabase', 'androidx.work.impl.WorkDatabase_Impl',
    'androidx.work.impl.WorkDatabase_Impl$*', '* extends androidx.room.RoomDatabase']) {
    assert.ok(rules.includes('-keep class ' + target + ' { *; }'), target);
  }
});

test('conversion saves only complete, matching PDF and ZIP signatures and discards partial files', async () => {
  const jobId = '9698c717-b780-4860-b687-150b170aa343';
  const moved = [], deleted = [];
  let status = 200, size = 100, head = 'JVBERi0=';
  const client = await service('convertedFile', {
    '../utils/fileUtils': { ensureDirectoryExists: async () => {} },
    'expo-file-system/legacy': {
      documentDirectory: 'app/', EncodingType: { Base64: 'base64' },
      downloadAsync: async (url, path) => {
        assert.equal(url, 'https://example.org/api/v1/documents/download/' + jobId);
        assert.match(path, /\.part$/);
        return { status };
      },
      getInfoAsync: async () => ({ exists: true, size }),
      readAsStringAsync: async (_, opts) => {
        assert.ok(opts.position === 0 && opts.length <= 5);
        return head;
      },
      moveAsync: async opts => moved.push(opts),
      deleteAsync: async path => deleted.push(path),
    },
  });
  const run = (ext = 'pdf') => client.downloadConverted('https://example.org', jobId,
    { jobId, outputSizeBytes: 100, outputFileName: '../old.pdf' }, ext);
  assert.throws(() => client.jobPath('../other'), /invalid/);
  assert.match((await run()).uri, /^app\/docsahayak_exports\/DocSahayak_.*\.pdf$/);
  head = 'UEsDBA==';
  assert.match((await run('docx')).uri, /\.docx$/);
  await assert.rejects(run(), /format/);
  size = 80;
  await assert.rejects(run(), /Incomplete/);
  status = 503;
  await assert.rejects(run(), /Download failed/);
  assert.equal(moved.length, 2);
  assert.equal(deleted.length, 3);
  assert.ok(deleted.every(path => path.endsWith('.part')));
});

test('preview checks ZIP size and CRC for compressed and stored entries', async () => {
  const zip = await service('../utils/zipUtils', { pako: { default: require('pako') } });
  const name = 'word/document.xml';
  const data = new TextEncoder().encode('DocSahayak '.repeat(16000));
  const bytes = zip.createZipArchive([{ name, data }, { name: 'image.jpg', data: data.slice(0, 10) }]);
  const archive = zip.readZipArchive(bytes);
  assert.equal(archive.get(name).getBytes().length, data.length);
  assert.equal(archive.get('image.jpg').getBytes().length, 10);
  const entry = Buffer.from(bytes).indexOf(Buffer.from([80, 75, 1, 2]));
  bytes[entry + 16] ^= 1;
  assert.throws(() => zip.readZipArchive(bytes).get(name).getBytes(), /integrity/);
  bytes[entry + 27] = 2;
  assert.throws(() => zip.readZipArchive(bytes).get(name).getBytes(), /too large/);
});

test('masked uploads recover from scoped copy failures but stop on full storage', async () => {
  let full = false, copies = 0, removed = [];
  const client = await service('../utils/fileUtils', {
    'react-native': { Linking: {}, Platform: {} },
    './unitConverter': { formatFileSize: String },
    './zipUtils': { base64ToUint8() {} },
    'expo-file-system/legacy': {
      cacheDirectory: 'cache/', documentDirectory: 'docs/',
      copyAsync: async () => { throw new Error(full ? 'ENOSPC' : 'scope denied'); },
      deleteAsync: async uri => removed.push(uri),
      getInfoAsync: async () => ({ exists: true, size: 123 }),
    },
    'expo-file-system': { File: class {
      constructor(uri) { this.uri = uri; }
      copy(to) { copies++; assert.match(to.uri, /^cache\/ds_upload_/); }
    } },
  });
  const stage = () => client.stageReadableFileForUpload('cache/private.pdf', '.pdf', true);
  const result = await stage();
  assert.equal(result.isTemp, true);
  assert.doesNotMatch(result.uri, /private/);
  full = true;
  await assert.rejects(stage(), /storage/);
  assert.equal(copies, 1);
  assert.equal(removed.length, 2);
  assert.ok(removed.every(uri => uri.startsWith('cache/ds_upload_')));
});

test('leaving the converter during a download discards the partial file', async () => {
  const controller = new AbortController();
  let deleted;
  const client = await service('convertedFile', {
    '../utils/fileUtils': { ensureDirectoryExists: async () => {} },
    'expo-file-system/legacy': {
      documentDirectory: 'app/', EncodingType: { Base64: 'base64' },
      downloadAsync: async () => { controller.abort(); return { status: 200 }; },
      getInfoAsync: async () => ({ exists: true, size: 100 }),
      readAsStringAsync: async () => 'JVBERi0=',
      deleteAsync: async path => { deleted = path; },
    },
  });
  const jobId = '9698c717-b780-4860-b687-150b170aa343';
  await assert.rejects(client.downloadConverted('https://example.org', jobId,
    { jobId, outputSizeBytes: 100 }, 'pdf', null, controller.signal), /cancelled/);
  assert.match(deleted, /\.part$/);
});

test('My files only counts and deletes visible selections after filtering', async () => {
  const { visibleSelection } = await service('fileSelection', {});
  const files = [{ id: 'photo', sizeBytes: 21 }, { id: 'pdf', sizeBytes: 12 }];
  const selected = new Set(['photo', 'hidden']);
  const result = visibleSelection(files, selected);
  assert.deepEqual([...result.ids], ['photo']);
  assert.equal(result.bytes, 21);
  assert.equal(result.all, false);
  assert.equal(visibleSelection(files.slice(0, 1), selected).all, true);
  assert.equal(visibleSelection([], selected).ids.length, 0);
  assert.equal(visibleSelection([], selected).all, false);
});

test('storage categories and filters agree for compressed exports and signatures', async () => {
  const { matchesFilter, fileCategory } = await service('fileSelection', {});
  for (const [tool, format, category] of [
    ['compressor', 'jpg', 'photo'], ['pdf-compress', 'PDF', 'pdf'],
    ['signature', 'png', 'signature'], ['passport', 'pdf', 'pdf'], ['pdf', 'docx', 'other'],
  ]) {
    const file = { tool, format };
    assert.equal(fileCategory(file), category);
    assert.equal(matchesFilter(file, category), true);
    assert.equal(matchesFilter(file, 'compressor'), ['compressor', 'pdf-compress'].includes(tool));
  }
});

test('manual downloads skip published copies and continue after a failed page', async () => {
  const api = await downloadService();
  const items = [{ uri: 'first', downloadUri: 'content://first' }, { uri: 'second' }, { uri: 'third' }];
  const calls = [];
  const save = async item => {
    calls.push(item.uri);
    if (calls.length === 1) throw new Error('full');
    return Object.assign(item, { downloadUri: 'content://' + item.uri });
  };
  assert.equal(await api.saveMissingCopies(items, save), 1);
  assert.equal(await api.saveMissingCopies(items, save), 0);
  assert.deepEqual(calls, ['second', 'third', 'second']);
});

test('private save offers a one-time public copy, then opens Downloads', async () => {
  let actions;
  const api = await service('downloads', {
    'react-native': { Platform: { OS: 'android', Version: 33 },
      Alert: { alert: (_, message, buttons) => { actions = buttons; } }, Linking: {} },
    expo: { requireOptionalNativeModule: () => ({}) },
  });
  api.showSaved(exportItem, {}, async item => ({ ...item, downloadUri: 'content://1', downloadStatus: 'saved' }));
  assert.equal(actions[2].text, 'Save to Downloads');
  await actions[2].onPress();
  assert.equal(actions[2].text, 'Open Downloads');
});

test('My files excludes unfinished and empty exports', async () => {
  const api = await service('../utils/fileUtils', {
    'react-native': { Linking: {}, Platform: {} },
    './unitConverter': { formatFileSize: String },
    './zipUtils': { base64ToUint8() {} },
    'expo-file-system/legacy': {
      documentDirectory: 'docs/',
      readDirectoryAsync: async () => ['ready.pdf', 'bad.docx.part', 'empty.pdf'],
      getInfoAsync: async uri => ({ exists: true, size: uri.endsWith('empty.pdf') ? 0 : 100 }),
    },
  });
  assert.deepEqual(Array.from(await api.listDiskExportedFiles(), item => item.fileName), ['ready.pdf']);
});
