import DownloadAction from '../../src/components/common/DownloadAction';
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import { PDFDocument } from 'pdf-lib';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { pickPdfFiles, inspectPdfDocument, writePdfToFile } from '../../src/services/pdfEngine';
import { PDFJS_WORKER_SCRIPT, PDFJS_LIB_SCRIPT } from '../../src/services/pdfViewerAssets';
import {
  readFileAsUint8Array,
  extractFileNameFromUri,
  shareFile,
} from '../../src/utils/fileUtils';
import { base64ToUint8, uint8ToBase64 } from '../../src/utils/zipUtils';
import { formatFileSize } from '../../src/utils/unitConverter';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import { radius, spacing } from '../../src/theme';

const LEVELS = [
  { id: 'lossless', label: 'Keep sharp text', scale: null, quality: null, desc: 'Clean PDF structure without re-rasterizing' },
  { id: 'balanced', label: 'Balanced size', scale: 1.35, quality: 0.72, desc: 'Scans and photos. Text becomes an image and cannot be searched.' },
  { id: 'small', label: 'Smallest file', scale: 1.0, quality: 0.52, desc: 'Lower quality. Text becomes an image and cannot be searched.' },
];

const getCacheFile = () => `${FileSystem.cacheDirectory}ds_pdf_compress_renderer_v1.html`;

const buildCompressHtml = () => `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:" />
  <meta charset="utf-8" />
  <script>${PDFJS_WORKER_SCRIPT}</script>
  <script>${PDFJS_LIB_SCRIPT}</script>
</head>
<body>
  <script>
    (function () {
      var b64Chunks = [];
      function post(msg) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(msg));
        }
      }
      function b64ToUint8(b64) {
        var bin = atob(b64);
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }

      window.__ffReset = function () { b64Chunks = []; };
      window.__ffAppendChunk = function (chunk) { if (chunk) b64Chunks.push(chunk); };
      window.__ffRenderCompressed = async function (scale, quality) {
        try {
          var full = b64Chunks.join('');
          b64Chunks = [];
          var bytes = b64ToUint8(full);
          full = null;

          var pdfDoc = await globalThis.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
          var encodedChars = 0;
          var canvas = document.createElement('canvas');
          var ctx = canvas.getContext('2d');

          for (var p = 1; p <= pdfDoc.numPages; p++) {
            var page = await pdfDoc.getPage(p);
            var origVp = page.getViewport({ scale: 1 });
            var vp = page.getViewport({ scale: scale || 1.25 });
            if (!(vp.width > 0 && vp.height > 0) || vp.width * vp.height > 8000000 || Math.max(vp.width, vp.height) > 8192) {
              throw new Error('Page too large to render safely. Try lower quality or a smaller page.');
            }
            canvas.width = Math.max(1, Math.round(vp.width));
            canvas.height = Math.max(1, Math.round(vp.height));
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport: vp }).promise;

            var b64 = canvas.toDataURL('image/jpeg', quality || 0.72).split(',')[1] || '';
            page.cleanup();
            canvas.width = canvas.height = 1;
            if (!b64) throw new Error('Page rendering failed. Try a lower quality.');
            encodedChars += b64.length;
            if (encodedChars > 24 * 1024 * 1024) throw new Error('Output too large. Select fewer pages or reduce quality.');
            var step = 140000;
            for (var o = 0; o < b64.length; o += step) {
              post({
                type: 'page_jpg_chunk',
                page: p,
                widthPt: origVp.width,
                heightPt: origVp.height,
                chunk: b64.slice(o, o + step),
                isLastChunk: o + step >= b64.length,
                total: pdfDoc.numPages,
              });
            }
          }
          post({ type: 'done', total: pdfDoc.numPages });
        } catch (err) {
          var isPwd = (err && err.name === 'PasswordException') || /password/i.test((err && err.message) || '');
          post({
            type: 'error',
            message: isPwd
              ? 'This PDF is password-protected and cannot be compressed.'
              : (err && err.message ? err.message : 'PDF compression failed.'),
          });
        } finally {
          if (pdfDoc) await pdfDoc.destroy();
        }
      };

      post({ type: 'ready' });
    })();
  </script>
</body>
</html>`;

export default function PdfCompressScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { addRecentFile } = useStorage();

  const [selectedPdf, setSelectedPdf] = useState(null);
  const [levelId, setLevelId] = useState('lossless');
  const [htmlUri, setHtmlUri] = useState(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [result, setResult] = useState(null);

  const webViewRef = useRef(null);
  const readyRef = useRef(false);
  const pendingJobRef = useRef(null);
  const chunkMapRef = useRef(new Map());
  const framesRef = useRef([]);

  const rendererStopped = () => {
    readyRef.current = false;
    pendingJobRef.current = null;
    framesRef.current = [];
    chunkMapRef.current.clear();
    setIsCompressing(false);
    setProgressText('');
    setHtmlUri(null);
    Alert.alert('PDF renderer stopped', 'Reopen this tool and try a smaller file or lower quality.');
  };

  useEffect(() => {
    (async () => {
      const target = getCacheFile();
      await FileSystem.writeAsStringAsync(target, buildCompressHtml(), {
        encoding: FileSystem.EncodingType.UTF8,
      });
      setHtmlUri(`${target}?t=${Date.now()}`);
    })().catch(rendererStopped);
  }, []);

  useEffect(() => {
    const uri = typeof params?.uri === 'string' ? params.uri : '';
    const name =
      typeof params?.name === 'string' && params.name.trim()
        ? params.name.trim()
        : extractFileNameFromUri(uri, 'Document.pdf');
    if (!uri) return;

    let active = true;
    (async () => {
      try {
        const meta = await inspectPdfDocument(uri, { maxBytes: 25 * 1024 * 1024, strict: true });
        if (!active) return;
        setSelectedPdf({
          uri,
          name,
          pageCount: meta.pageCount || 1,
          sizeBytes: meta.sizeBytes || 0,
          sizeFormatted: formatFileSize(meta.sizeBytes || 0),
        });
        setResult(null);
      } catch (err) {
        if (active) Alert.alert('File error', err?.message || 'Select a valid PDF.');
      }
    })();

    return () => {
      active = false;
    };
  }, [params?.uri, params?.name]);

  const handlePickPdf = async () => {
    try {
      const files = await pickPdfFiles(false);
      if (!files || files.length === 0) return;
      const picked = files[0];
      const meta = await inspectPdfDocument(picked.uri, { maxBytes: 25 * 1024 * 1024, strict: true });
      setSelectedPdf({
        uri: picked.uri,
        name: picked.name || 'Document.pdf',
        pageCount: meta.pageCount || 1,
        sizeBytes: meta.sizeBytes || picked.sizeBytes || 0,
        sizeFormatted: formatFileSize(meta.sizeBytes || picked.sizeBytes || 0),
      });
      setResult(null);
    } catch (err) {
      Alert.alert('File error', err?.message || 'Unable to open PDF.');
    }
  };

  const finishCompressedPdf = async (outBytes) => {
    try {
      if (!outBytes?.length) throw new Error('No PDF was produced.');
      if (selectedPdf.sizeBytes && outBytes.length >= selectedPdf.sizeBytes) {
        Alert.alert('No size reduction', 'Your original is already as small or smaller. No duplicate was saved.');
        return;
      }
      setProgressText('Saving compressed PDF…');
      const fileName = `docsahayak_compressed_${Date.now()}.pdf`;
      const destUri = `${FileSystem.documentDirectory}docsahayak_exports/${fileName}`;
      await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}docsahayak_exports/`, {
        intermediates: true,
      }).catch(() => {});

      const partial = destUri + '.part';
      try {
        await writePdfToFile(partial, outBytes);
        await FileSystem.moveAsync({ from: partial, to: destUri });
      } catch (error) {
        await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => {});
        throw error;
      }
      const finalBytes = outBytes.length;

      const entry = await addRecentFile({
        fileName,
        displayName: 'Compressed PDF',
        uri: destUri,
        tool: 'pdf-compress',
        sizeBytes: finalBytes,
        sizeFormatted: formatFileSize(finalBytes),
        format: 'pdf',
      });


      setResult({
        ...entry,
        uri: destUri,
        fileName,
        sizeBytes: finalBytes,
        sizeFormatted: formatFileSize(finalBytes),
        savedPct:
          selectedPdf?.sizeBytes > 0
            ? Math.round(((selectedPdf.sizeBytes - finalBytes) / selectedPdf.sizeBytes) * 100)
            : 0,
      });
    } catch (err) {
      Alert.alert('Save failed', err?.message || 'Unable to save compressed PDF.');
    } finally {
      setIsCompressing(false);
      setProgressText('');
    }
  };

  const handleWebViewMessage = async (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready') {
        readyRef.current = true;
        if (pendingJobRef.current) {
          const job = pendingJobRef.current;
          pendingJobRef.current = null;
          dispatchRenderJob(job);
        }
      } else if (msg.type === 'page_jpg_chunk') {
        setProgressText(`Compressing page ${msg.page} of ${msg.total}...`);
        const arr = chunkMapRef.current.get(msg.page) || [];
        arr.push(msg.chunk);
        chunkMapRef.current.set(msg.page, arr);
        if (msg.isLastChunk) {
          const full = arr.join('');
          chunkMapRef.current.delete(msg.page);
          framesRef.current.push({
            page: msg.page,
            widthPt: msg.widthPt,
            heightPt: msg.heightPt,
            jpgBytes: base64ToUint8(full),
          });
        }
      } else if (msg.type === 'done') {
        if (!msg.total || framesRef.current.length !== msg.total || chunkMapRef.current.size) {
          throw new Error('Incomplete PDF. Try a smaller batch.');
        }
        setProgressText('Rebuilding compact PDF...');
        const frames = framesRef.current.slice().sort((a, b) => a.page - b.page);
        framesRef.current = [];
        const newDoc = await PDFDocument.create();
        for (const f of frames) {
          const img = await newDoc.embedJpg(f.jpgBytes);
          const page = newDoc.addPage([f.widthPt, f.heightPt]);
          page.drawImage(img, { x: 0, y: 0, width: f.widthPt, height: f.heightPt });
        }
        const savedBytes = await newDoc.save({ useObjectStreams: true });
        await finishCompressedPdf(savedBytes);
      } else if (msg.type === 'error') {
        throw new Error(msg.message || 'Unable to compress this PDF.');
      }
    } catch (err) {
      framesRef.current = [];
      chunkMapRef.current.clear();
      setIsCompressing(false);
      setProgressText('');
      Alert.alert('Compression error', err?.message || 'Unexpected error.');
    }
  };

  const dispatchRenderJob = (job) => {
    chunkMapRef.current = new Map();
    framesRef.current = [];
    webViewRef.current.injectJavaScript('window.__ffReset && window.__ffReset(); true;');
    const step = 150000;
    for (let o = 0; o < job.pdfBase64.length; o += step) {
      const slice = job.pdfBase64.slice(o, o + step);
      webViewRef.current.injectJavaScript(
        `window.__ffAppendChunk && window.__ffAppendChunk("${slice}"); true;`
      );
    }
    webViewRef.current.injectJavaScript(
      `window.__ffRenderCompressed && window.__ffRenderCompressed(${job.scale}, ${job.quality}); true;`
    );
  };

  const handleCompress = async () => {
    if (!selectedPdf) {
      Alert.alert('No PDF', 'Pick a PDF file first.');
      return;
    }

    if (levelId !== 'lossless' && !htmlUri) {
      Alert.alert('Renderer unavailable', 'Reopen this tool or select Keep sharp text.');
      return;
    }
    const level = LEVELS.find((l) => l.id === levelId) || LEVELS[1];

    try {
      setIsCompressing(true);
      setResult(null);
      setProgressText('Reading PDF on your device...');

      const bytes = await readFileAsUint8Array(selectedPdf.uri, '.pdf');

      if (bytes.length > 25 * 1024 * 1024) throw new Error('Select a PDF up to 25 MB.');
      if (level.id === 'lossless') {
        setProgressText('Optimizing PDF objects...');
        const loaded = await PDFDocument.load(bytes, { ignoreEncryption: false });
        const outBytes = await loaded.save({ useObjectStreams: true });
        await finishCompressedPdf(outBytes);
        return;
      }

      if (selectedPdf.pageCount > 45) {
        throw new Error('Image re-compression supports up to 45 pages on-device. Use Keep sharp text for larger PDFs.');
      }

      const job = {
        pdfBase64: uint8ToBase64(bytes),
        scale: level.scale,
        quality: level.quality,
      };
      if (readyRef.current && webViewRef.current) {
        dispatchRenderJob(job);
      } else {
        pendingJobRef.current = job;
      }
    } catch (err) {
      framesRef.current = [];
      chunkMapRef.current.clear();
      setIsCompressing(false);
      setProgressText('');
      const msg = String(err?.message || '');
      Alert.alert(
        'Compression failed',
        /encrypt|password/i.test(msg)
          ? 'This PDF is password-protected. Remove its password before compressing.'
          : msg || 'Unable to compress this PDF.'
      );
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        hasConversionInput={!!selectedPdf}
        title="Compress PDF"
        subtitle="Shrink PDF size cleanly on your device"
        showBack
      />

      {htmlUri && (
        <View style={styles.hiddenRenderer} pointerEvents="none">
          <WebView
            ref={webViewRef}
            source={{ uri: htmlUri }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            allowFileAccess
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            onError={rendererStopped}
            onRenderProcessGone={rendererStopped}
            onMessage={handleWebViewMessage}
          />
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!selectedPdf ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={[styles.emptyIconBox, { backgroundColor: '#D1FAE5' }]}>
              <Ionicons name="contract-outline" size={32} color="#059669" />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Choose a PDF</Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Reduce PDF file size directly on your phone for portal uploads.
            </Text>
            <TouchableOpacity
              onPress={handlePickPdf}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
            >
              <Ionicons name="folder-open-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Choose PDF document</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <Card>
              <View style={styles.fileRow}>
                <View style={[styles.fileIconBox, { backgroundColor: '#D1FAE5' }]}>
                  <Ionicons name="document-text" size={22} color="#059669" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fileName, { color: theme.text }]} numberOfLines={1}>
                    {selectedPdf.name}
                  </Text>
                  <Text style={[styles.fileMeta, { color: theme.textSecondary }]}>
                    {selectedPdf.pageCount} {selectedPdf.pageCount === 1 ? 'page' : 'pages'} · {selectedPdf.sizeFormatted}
                  </Text>
                </View>
                <TouchableOpacity disabled={isCompressing} onPress={handlePickPdf}>
                  <Text style={[styles.changeLink, { color: theme.primary }]}>Change</Text>
                </TouchableOpacity>
              </View>
            </Card>

            <Card>
              <Text style={[styles.sectionLabel, { color: theme.text }]}>Compression level</Text>
              <View style={{ gap: 8 }}>
                {LEVELS.map((lvl) => {
                  const active = levelId === lvl.id;
                  return (
                    <TouchableOpacity
                      key={lvl.id}
                      disabled={isCompressing} onPress={() => setLevelId(lvl.id)}
                      style={[
                        styles.levelOption,
                        {
                          backgroundColor: active ? theme.badgeBg : theme.surfaceSubtle,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={active ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={active ? theme.primary : theme.textMuted}
                      />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={[styles.levelTitle, { color: theme.text }]}>{lvl.label}</Text>
                        <Text style={[styles.levelDesc, { color: theme.textSecondary }]}>{lvl.desc}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                onPress={handleCompress}
                disabled={isCompressing}
                style={[styles.compressBtn, { backgroundColor: theme.primary }]}
              >
                {isCompressing ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.compressBtnText}>{progressText || 'Compressing...'}</Text>
                  </View>
                ) : (
                  <>
                    <Ionicons name="contract-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.compressBtnText}>Compress PDF</Text>
                  </>
                )}
              </TouchableOpacity>
            </Card>

            {result && (
              <Card style={{ borderColor: theme.success, borderWidth: 1 }}>
                <Text style={[styles.resultTitle, { color: theme.text }]}>Compression complete</Text>
                <Text style={[styles.resultSub, { color: theme.textSecondary }]}>
                  {selectedPdf.sizeFormatted} → {result.sizeFormatted}
                  {result.savedPct > 0 ? ` (${result.savedPct}% smaller)` : ' (optimized)'}
                </Text>

                <DownloadAction items={[result]} />
                <View style={styles.resultActions}>
                  <TouchableOpacity
                    onPress={() =>
                      router.push({
                        pathname: '/studio/pdf-viewer',
                        params: { uri: result.uri, name: result.fileName },
                      })
                    }
                    style={[styles.resultBtn, { backgroundColor: theme.primary }]}
                  >
                    <Ionicons name="eye-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.resultBtnText}>Open PDF</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => shareFile(result.uri, 'application/pdf', result.fileName)
                      .catch(() => Alert.alert('Could not share PDF', 'Try opening it from My files.'))}
                    style={[styles.resultBtn, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border, borderWidth: 1 }]}
                  >
                    <Ionicons name="share-outline" size={16} color={theme.text} />
                    <Text style={[styles.resultBtnText, { color: theme.text }]}>Share</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            )}
          </View>
        )}
      </ScrollView>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  hiddenRenderer: { position: 'absolute', width: 2, height: 2, opacity: 0.01, left: -10, top: -10 },
  scrollContent: { padding: spacing.base, paddingBottom: 32 },
  emptyCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: 26,
    alignItems: 'center',
    marginTop: 12,
  },
  emptyIconBox: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 18, fontWeight: '800' },
  emptySub: { fontSize: 13.5, textAlign: 'center', lineHeight: 20, marginTop: 6, marginBottom: 20 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: radius.lg,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fileIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: { fontSize: 15, fontWeight: '700' },
  fileMeta: { fontSize: 12.5, marginTop: 2 },
  changeLink: { fontSize: 13, fontWeight: '700' },
  sectionLabel: { fontSize: 13.5, fontWeight: '700', marginBottom: 10 },
  levelOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  levelTitle: { fontSize: 13.5, fontWeight: '700' },
  levelDesc: { fontSize: 12, marginTop: 2 },
  compressBtn: {
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  compressBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  resultTitle: { fontSize: 15, fontWeight: '800' },
  resultSub: { fontSize: 13, marginTop: 4 },
  resultActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  resultBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  resultBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
