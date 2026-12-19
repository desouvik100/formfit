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
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { pickPdfFiles, inspectPdfDocument } from '../../src/services/pdfEngine';
import { PDFJS_WORKER_SCRIPT, PDFJS_LIB_SCRIPT } from '../../src/services/pdfViewerAssets';
import {
  readFileAsUint8Array,
  extractFileNameFromUri,
  writeBase64TempFile,
  saveExportedFile,
  shareFile,
} from '../../src/utils/fileUtils';
import { base64ToUint8, createZipArchive, uint8ToBase64 } from '../../src/utils/zipUtils';
import { formatFileSize } from '../../src/utils/unitConverter';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import { radius, spacing } from '../../src/theme';

const QUALITY_OPTIONS = [
  { id: 'standard', label: 'Standard', jpegQuality: 0.72, scale: 1.5, desc: 'Compact size' },
  { id: 'high', label: 'High', jpegQuality: 0.88, scale: 2.0, desc: 'Recommended' },
  { id: 'ultra', label: 'Crisp', jpegQuality: 0.96, scale: 2.6, desc: 'Sharpest print' },
];

const getRendererCacheFile = () =>
  `${FileSystem.cacheDirectory}ds_pdf_image_renderer_v1.html`;

const buildRendererHtml = () => `<!DOCTYPE html>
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
      window.__ffRenderPages = async function (pages, format, jpegQuality, scale) {
        try {
          var full = b64Chunks.join('');
          b64Chunks = [];
          var bytes = b64ToUint8(full);
          full = null;

          var pdfDoc = await globalThis.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
          var mime = format === 'png' ? 'image/png' : 'image/jpeg';
          var encodedChars = 0;
          var canvas = document.createElement('canvas');
          var ctx = canvas.getContext('2d');

          var validPages = (pages || []).filter(function (p) { return p >= 1 && p <= pdfDoc.numPages; });
          for (var i = 0; i < validPages.length; i++) {
            var pNum = validPages[i];
            var page = await pdfDoc.getPage(pNum);
            var vp = page.getViewport({ scale: scale || 2.0 });
            if (!(vp.width > 0 && vp.height > 0) || vp.width * vp.height > 8000000 || Math.max(vp.width, vp.height) > 8192) {
              throw new Error('Page too large to render safely. Try lower quality or a smaller page.');
            }
            canvas.width = Math.max(1, Math.round(vp.width));
            canvas.height = Math.max(1, Math.round(vp.height));
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport: vp }).promise;

            var dataUrl = format === 'png'
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL('image/jpeg', jpegQuality || 0.88);
            var rawB64 = dataUrl.split(',')[1] || '';

            // Send image base64 in safe 140KB chunks for large PNG/crisp exports
            page.cleanup();
            canvas.width = canvas.height = 1;
            if (!rawB64) throw new Error('Page rendering failed. Try a lower quality.');
            encodedChars += rawB64.length;
            if (encodedChars > 24 * 1024 * 1024) throw new Error('Output too large. Select fewer pages or reduce quality.');
            var step = 140000;
            for (var o = 0; o < rawB64.length; o += step) {
              post({
                type: 'page_chunk',
                page: pNum,
                chunk: rawB64.slice(o, o + step),
                isLastChunk: o + step >= rawB64.length,
                index: i + 1,
                total: validPages.length,
              });
            }
          }
          post({ type: 'all_done', count: validPages.length });
        } catch (err) {
          var isPwd = (err && err.name === 'PasswordException') || /password/i.test((err && err.message) || '');
          post({
            type: 'render_error',
            message: isPwd
              ? 'This PDF is password-protected. Remove its password before converting pages.'
              : (err && err.message ? err.message : 'Unable to convert PDF pages.'),
          });
        } finally {
          if (pdfDoc) await pdfDoc.destroy();
        }
      };

      post({ type: 'renderer_ready' });
    })();
  </script>
</body>
</html>`;

export const parsePageSelection = (rawText, totalPages) => {
  const maxPage = Math.max(1, totalPages || 1);
  const selected = new Set();
  const tokens = String(rawText || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const token of tokens) {
    if (!/^\d+(?:\s*-\s*\d+)?$/.test(token)) return [];
    const [a, b = a] = token.split('-').map(Number);
    if (Math.min(a, b) < 1 || Math.max(a, b) > maxPage) return [];
    for (let page = Math.min(a, b); page <= Math.max(a, b); page++) {
      selected.add(page);
      if (selected.size > 50) return Array.from(selected);
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
};

export default function PdfToImagesScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { addRecentFile } = useStorage();

  const initialFormat = params?.format === 'png' ? 'png' : 'jpg';
  const screenModeTitle = params?.title === 'PDF to images' ? 'PDF to images' : params?.format === 'png' ? 'PDF to images' : 'PDF to JPG';

  const [selectedPdf, setSelectedPdf] = useState(null);
  const [format, setFormat] = useState(initialFormat);
  const [pageMode, setPageMode] = useState('all'); // 'all' | 'selected'
  const [pageRangeText, setPageRangeText] = useState('1');
  const [selectedChips, setSelectedChips] = useState([1]);
  const [qualityId, setQualityId] = useState('high');
  const [exportMode, setExportMode] = useState('separate'); // 'separate' | 'zip'

  const [rendererHtmlUri, setRendererHtmlUri] = useState(null);
  const [isConverting, setIsConverting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [exportResult, setExportResult] = useState(null);

  const webViewRef = useRef(null);
  const pageChunksRef = useRef(new Map());
  const collectedPagesRef = useRef([]);
  const pendingRenderJobRef = useRef(null);
  const rendererReadyRef = useRef(false);

  useEffect(() => {
    setFormat(params?.format === 'png' ? 'png' : 'jpg');
  }, [params?.format]);

  const rendererStopped = () => {
    rendererReadyRef.current = false;
    pendingRenderJobRef.current = null;
    collectedPagesRef.current = [];
    pageChunksRef.current.clear();
    setIsConverting(false);
    setProgressText('');
    setRendererHtmlUri(null);
    Alert.alert('PDF renderer stopped', 'Reopen this tool and try a smaller file or lower quality.');
  };

  useEffect(() => {
    (async () => {
      const targetUri = getRendererCacheFile();
      await FileSystem.writeAsStringAsync(targetUri, buildRendererHtml(), {
        encoding: FileSystem.EncodingType.UTF8,
      });
      setRendererHtmlUri(`${targetUri}?t=${Date.now()}`);
    })().catch(rendererStopped);
  }, []);

  useEffect(() => {
    const incomingUri = typeof params?.uri === 'string' ? params.uri : '';
    const incomingName =
      typeof params?.name === 'string' && params.name.trim()
        ? params.name.trim()
        : extractFileNameFromUri(incomingUri, 'Document.pdf');
    if (!incomingUri) return;

    let active = true;
    (async () => {
      try {
        const meta = await inspectPdfDocument(incomingUri, { maxBytes: 25 * 1024 * 1024, strict: true });
        if (!active) return;
        const count = meta.pageCount || 1;
        setSelectedPdf({
          uri: incomingUri,
          name: incomingName,
          pageCount: count,
          sizeFormatted: meta.sizeFormatted || 'Saved',
        });
        setPageRangeText(count > 1 ? `1-${Math.min(count, 3)}` : '1');
        setSelectedChips([1]);
        setExportResult(null);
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
      const count = meta.pageCount || 1;

      setSelectedPdf({
        uri: picked.uri,
        name: picked.name || 'Document.pdf',
        pageCount: count,
        sizeFormatted: meta.sizeFormatted || formatFileSize(picked.size || 0),
      });
      setPageRangeText(count > 1 ? `1-${Math.min(count, 3)}` : '1');
      setSelectedChips([1]);
      setExportResult(null);
    } catch (err) {
      Alert.alert('File error', err?.message || 'Unable to select PDF.');
    }
  };

  const toggleChipPage = (pNum) => {
    const next = selectedChips.includes(pNum)
      ? selectedChips.filter((p) => p !== pNum)
      : [...selectedChips, pNum].sort((a, b) => a - b);
    setSelectedChips(next);
    setPageRangeText(next.join(', '));
  };

  const finalizeExport = async (renderedPages) => {
    const ext = format === 'png' ? 'png' : 'jpg';
    const baseStem = (selectedPdf?.name || 'Document')
      .replace(/\.pdf$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 28) || 'document';

    const savedItems = [];
    const saveTemp = async (uri, label, format) => {
      try {
        return await saveExportedFile(uri, label, format);
      } finally {
        await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      }
    };
    try {
      if (exportMode === 'zip') {
        setProgressText('Packaging ZIP archive on your device...');
        const zipEntries = renderedPages.map((p) => ({
          name: `${baseStem}_page_${String(p.page).padStart(2, '0')}.${ext}`,
          data: base64ToUint8(p.base64),
        }));
        renderedPages.fill(null);
        const zipBytes = createZipArchive(zipEntries);
        zipEntries.length = 0;
        const zipB64 = uint8ToBase64(zipBytes);
        const tempZip = await writeBase64TempFile(zipB64, 'pdf_pages', 'zip');
        const saved = await saveTemp(tempZip, `docsahayak_${baseStem}_pages`, 'zip');

        const displayName = `${renderedPages.length} ${ext.toUpperCase()} pages ZIP`;
        const entry = await addRecentFile({
          fileName: saved.fileName,
          displayName,
          uri: saved.uri,
          tool: 'pdf-to-images',
          sizeBytes: saved.sizeBytes,
          sizeFormatted: saved.sizeFormatted,
          format: 'zip',
        });

        setExportResult({
          mode: 'zip',
          uri: saved.uri,
          fileName: saved.fileName,
          sizeFormatted: saved.sizeFormatted,
          count: renderedPages.length,
          ext,
          items: [entry],
        });
      } else {
        for (let i = 0; i < renderedPages.length; i++) {
          const p = renderedPages[i];
          renderedPages[i] = null;
          setProgressText(`Saving page ${i + 1} of ${renderedPages.length}...`);
          const tempImg = await writeBase64TempFile(p.base64, 'pdf_page', ext);
          const saved = await saveTemp(tempImg, `docsahayak_${baseStem}_p${p.page}`, ext);

          const entry = await addRecentFile({
            fileName: saved.fileName,
            displayName: `PDF page ${p.page} (${ext.toUpperCase()})`,
            uri: saved.uri,
            tool: 'pdf-to-images',
            sizeBytes: saved.sizeBytes,
            sizeFormatted: saved.sizeFormatted,
            format: ext,
          });
          savedItems.push({ ...entry, page: p.page });
        }

        setExportResult({
          mode: 'separate',
          uri: savedItems[0]?.uri,
          fileName: savedItems[0]?.fileName,
          sizeFormatted:
            savedItems.length === 1
              ? savedItems[0].sizeFormatted
              : `${savedItems.length} ${ext.toUpperCase()} files`,
          count: savedItems.length,
          ext,
          items: savedItems,
        });
      }
    } catch (err) {
      const saved = savedItems.map(item => item.page).join(', ');
      Alert.alert(saved ? 'Some pages saved' : 'Export failed',
        (saved ? 'In My files: pages ' + saved + '. ' : '') + (err?.message || 'Unable to save converted images.'));
    } finally {
      setIsConverting(false);
      setProgressText('');
    }
  };

  const triggerWebViewRenderJob = (job) => {
    if (!webViewRef.current || !rendererReadyRef.current) return;
    pageChunksRef.current = new Map();
    collectedPagesRef.current = [];
    webViewRef.current.injectJavaScript('window.__ffReset && window.__ffReset(); true;');
    const step = 150000;
    const b64 = job.pdfBase64;
    for (let o = 0; o < b64.length; o += step) {
      const slice = b64.slice(o, o + step);
      webViewRef.current.injectJavaScript(
        `window.__ffAppendChunk && window.__ffAppendChunk("${slice}"); true;`
      );
    }
    webViewRef.current.injectJavaScript(
      `window.__ffRenderPages && window.__ffRenderPages(${JSON.stringify(job.pages)}, "${job.format}", ${job.jpegQuality}, ${job.scale}); true;`
    );
  };

  const handleWebViewMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'renderer_ready') {
        rendererReadyRef.current = true;
        if (pendingRenderJobRef.current) {
          const job = pendingRenderJobRef.current;
          pendingRenderJobRef.current = null;
          triggerWebViewRenderJob(job);
        }
      } else if (msg.type === 'page_chunk') {
        setProgressText(`Rendering page ${msg.index} of ${msg.total}...`);
        const arr = pageChunksRef.current.get(msg.page) || [];
        arr.push(msg.chunk);
        pageChunksRef.current.set(msg.page, arr);
        if (msg.isLastChunk) {
          const fullB64 = arr.join('');
          pageChunksRef.current.delete(msg.page);
          collectedPagesRef.current.push({ page: msg.page, base64: fullB64 });
        }
      } else if (msg.type === 'all_done') {
        if (!msg.count || msg.count !== collectedPagesRef.current.length || pageChunksRef.current.size) {
          throw new Error('Not all pages arrived. Try a smaller batch.');
        }
        const pages = collectedPagesRef.current.slice();
        collectedPagesRef.current = [];
        finalizeExport(pages);
      } else if (msg.type === 'render_error') {
        throw new Error(msg.message || 'Unable to render pages.');
      }
    } catch (error) {
      collectedPagesRef.current = [];
      pageChunksRef.current.clear();
      setIsConverting(false);
      setProgressText('');
      Alert.alert('Conversion failed', error.message);
    }
  };

  const handleConvert = async () => {
    if (!selectedPdf) {
      Alert.alert('No PDF selected', 'Pick a PDF file first.');
      return;
    }

    if (!rendererHtmlUri) {
      Alert.alert('Renderer unavailable', 'Reopen this tool to try again.');
      return;
    }
    const total = selectedPdf.pageCount || 1;
    const targetPages =
      pageMode === 'all'
        ? Array.from({ length: Math.min(total, 51) }, (_, idx) => idx + 1)
        : parsePageSelection(pageRangeText, total);

    if (targetPages.length === 0) {
      Alert.alert('Invalid pages', `Enter page numbers between 1 and ${total} (e.g. 1, 3-5).`);
      return;
    }

    if (targetPages.length > 50) {
      Alert.alert(
        'Too many pages at once',
        'Please select up to 50 pages per batch so your device stays responsive.'
      );
      return;
    }

    const qualitySpec = QUALITY_OPTIONS.find((q) => q.id === qualityId) || QUALITY_OPTIONS[1];

    try {
      setIsConverting(true);
      setExportResult(null);
      setProgressText('Reading PDF on your device...');

      const bytes = await readFileAsUint8Array(selectedPdf.uri, '.pdf');
      if (bytes.length > 25 * 1024 * 1024) {
        throw new Error('This PDF exceeds the 25 MB on-device conversion limit. Try splitting pages first.');
      }
      const pdfBase64 = uint8ToBase64(bytes);

      const job = {
        pdfBase64,
        pages: targetPages,
        format,
        jpegQuality: qualitySpec.jpegQuality,
        scale: qualitySpec.scale,
      };

      setProgressText(`Rendering ${targetPages.length} ${targetPages.length === 1 ? 'page' : 'pages'}...`);
      if (rendererReadyRef.current && webViewRef.current) {
        triggerWebViewRenderJob(job);
      } else {
        pendingRenderJobRef.current = job;
      }
    } catch (err) {
      setIsConverting(false);
      setProgressText('');
      Alert.alert('Conversion failed', err?.message || 'Unable to process PDF.');
    }
  };

  const handleShareResult = async (itemUri, ext) => {
    try {
      const mime = ext === 'zip' ? 'application/zip' : ext === 'png' ? 'image/png' : 'image/jpeg';
      await shareFile(itemUri, mime, 'Save or Share Export');
    } catch (err) {
      Alert.alert('Share failed', err?.message || 'Unable to share exported file.');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        hasConversionInput={!!selectedPdf}
        title={screenModeTitle}
        subtitle={`Convert PDF pages to ${format.toUpperCase()} or ZIP on-device`}
        showBack
      />

      {/* Offscreen PDF.js Canvas Renderer (On-device only) */}
      {rendererHtmlUri && (
        <View style={styles.hiddenRenderer} pointerEvents="none">
          <WebView
            ref={webViewRef}
            source={{ uri: rendererHtmlUri }}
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
            <View style={[styles.emptyIconBox, { backgroundColor: '#FFE4E8' }]}>
              <Ionicons name="images-outline" size={32} color="#E11D48" />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Choose a PDF</Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Export all pages or selected pages as JPG, PNG, or a single ZIP archive — processed locally on your device.
            </Text>

            <TouchableOpacity
              onPress={handlePickPdf}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              activeOpacity={0.86}
            >
              <Ionicons name="folder-open-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Choose PDF document</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.stackGap}>
            <Card>
              <View style={styles.fileRow}>
                <View style={[styles.fileIconBox, { backgroundColor: '#FFE4E8' }]}>
                  <Ionicons name="document-text" size={22} color="#E11D48" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fileName, { color: theme.text }]} numberOfLines={1}>
                    {selectedPdf.name}
                  </Text>
                  <Text style={[styles.fileMeta, { color: theme.textSecondary }]}>
                    {selectedPdf.pageCount} {selectedPdf.pageCount === 1 ? 'page' : 'pages'} · {selectedPdf.sizeFormatted}
                  </Text>
                </View>
                <TouchableOpacity disabled={isConverting} onPress={handlePickPdf}>
                  <Text style={[styles.changeLink, { color: theme.primary }]}>Change</Text>
                </TouchableOpacity>
              </View>
            </Card>

            <Card>
              <Text style={[styles.sectionLabel, { color: theme.text }]}>Image format</Text>
              <View style={styles.segmentRow}>
                {[
                  { id: 'jpg', label: 'JPG (smaller)' },
                  { id: 'png', label: 'PNG (lossless)' },
                ].map((opt) => {
                  const active = format === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      disabled={isConverting} onPress={() => setFormat(opt.id)}
                      style={[
                        styles.segmentBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.segmentText, { color: active ? '#FFFFFF' : theme.text }]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.sectionLabel, { color: theme.text, marginTop: 14 }]}>Pages</Text>
              <View style={styles.segmentRow}>
                {[
                  { id: 'all', label: `All pages (${selectedPdf.pageCount})` },
                  { id: 'selected', label: 'Selected pages' },
                ].map((opt) => {
                  const active = pageMode === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      disabled={isConverting} onPress={() => setPageMode(opt.id)}
                      style={[
                        styles.segmentBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.segmentText, { color: active ? '#FFFFFF' : theme.text }]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {pageMode === 'selected' && (
                <View style={{ marginTop: 10 }}>
                  <TextInput
                    editable={!isConverting} value={pageRangeText}
                    onChangeText={(txt) => {
                      setPageRangeText(txt);
                      setSelectedChips(parsePageSelection(txt, selectedPdf.pageCount));
                    }}
                    placeholder="Example: 1, 3-5"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.rangeInput,
                      {
                        backgroundColor: theme.surfaceSubtle,
                        color: theme.text,
                        borderColor: theme.border,
                      },
                    ]}
                  />
                  {selectedPdf.pageCount <= 24 && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                      <View style={styles.chipsRow}>
                        {Array.from({ length: selectedPdf.pageCount }, (_, i) => i + 1).map((p) => {
                          const picked = selectedChips.includes(p);
                          return (
                            <TouchableOpacity
                              key={p}
                              disabled={isConverting} onPress={() => toggleChipPage(p)}
                              style={[
                                styles.pageChip,
                                {
                                  backgroundColor: picked ? theme.primary : theme.surfaceSubtle,
                                  borderColor: picked ? theme.primary : theme.border,
                                },
                              ]}
                            >
                              <Text style={[styles.pageChipText, { color: picked ? '#FFFFFF' : theme.text }]}>
                                {p}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                  )}
                </View>
              )}

              <Text style={[styles.sectionLabel, { color: theme.text, marginTop: 14 }]}>Quality</Text>
              <View style={styles.segmentRow}>
                {QUALITY_OPTIONS.map((q) => {
                  const active = qualityId === q.id;
                  return (
                    <TouchableOpacity
                      key={q.id}
                      disabled={isConverting} onPress={() => setQualityId(q.id)}
                      style={[
                        styles.segmentBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.segmentText, { color: active ? '#FFFFFF' : theme.text }]}>
                        {q.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.sectionLabel, { color: theme.text, marginTop: 14 }]}>Save format</Text>
              <View style={styles.segmentRow}>
                {[
                  { id: 'separate', label: 'Separate images' },
                  { id: 'zip', label: 'Single ZIP file' },
                ].map((m) => {
                  const active = exportMode === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      disabled={isConverting} onPress={() => setExportMode(m.id)}
                      style={[
                        styles.segmentBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.segmentText, { color: active ? '#FFFFFF' : theme.text }]}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                onPress={handleConvert}
                disabled={isConverting}
                style={[styles.convertBtn, { backgroundColor: theme.primary }]}
                activeOpacity={0.86}
              >
                {isConverting ? (
                  <View style={styles.progressRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.convertBtnText}>{progressText || 'Converting...'}</Text>
                  </View>
                ) : (
                  <>
                    <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.convertBtnText}>
                      Export {exportMode === 'zip' ? 'as ZIP' : `as ${format.toUpperCase()}`}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </Card>

            {exportResult && (
              <Card style={{ borderColor: theme.success, borderWidth: 1 }}>
                <View style={styles.resultHeader}>
                  <Ionicons name="checkmark-circle" size={22} color={theme.success} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.resultTitle, { color: theme.text }]}>
                      Exported {exportResult.count} {exportResult.count === 1 ? 'image' : 'images'}
                    </Text>
                    <Text style={[styles.resultSub, { color: theme.textSecondary }]}>
                      {exportResult.sizeFormatted}
                    </Text>
                  </View>
                </View>

                <DownloadAction items={exportResult.items} />
                <View style={styles.resultActions}>
                  <TouchableOpacity
                    onPress={() =>
                      handleShareResult(
                        exportResult.uri,
                        exportResult.mode === 'zip' ? 'zip' : exportResult.ext
                      )
                    }
                    style={[styles.resultBtn, { backgroundColor: theme.primary }]}
                  >
                    <Ionicons name="share-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.resultBtnText}>
                      {exportResult.mode === 'zip' ? 'Share ZIP' : 'Share first image'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => router.push('/(tabs)/files')}
                    style={[styles.resultBtn, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border, borderWidth: 1 }]}
                  >
                    <Ionicons name="folder-open-outline" size={16} color={theme.text} />
                    <Text style={[styles.resultBtnText, { color: theme.text }]}>My files</Text>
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
  hiddenRenderer: {
    position: 'absolute',
    width: 2,
    height: 2,
    opacity: 0.01,
    left: -10,
    top: -10,
  },
  scrollContent: {
    padding: spacing.base,
    paddingBottom: 32,
  },
  stackGap: { gap: 14 },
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
  sectionLabel: { fontSize: 13.5, fontWeight: '700', marginBottom: 8 },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  segmentText: { fontSize: 12.5, fontWeight: '700' },
  rangeInput: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  chipsRow: { flexDirection: 'row', gap: 6 },
  pageChip: {
    minWidth: 34,
    height: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageChipText: { fontSize: 12.5, fontWeight: '700' },
  convertBtn: {
    marginTop: 18,
    paddingVertical: 14,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  convertBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  resultHeader: { flexDirection: 'row', alignItems: 'center' },
  resultTitle: { fontSize: 15, fontWeight: '800' },
  resultSub: { fontSize: 12.5, marginTop: 2 },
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
