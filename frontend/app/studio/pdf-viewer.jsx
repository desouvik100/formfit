import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import { useTheme } from '../../src/context/ThemeContext';
import { inspectPdfDocument } from '../../src/services/pdfEngine';
import { parseDocxToHtml } from '../../src/services/docxViewerParser';
import {
  readFileAsUint8Array,
  extractFileNameFromUri,
  shareFile,
} from '../../src/utils/fileUtils';
import { uint8ToBase64 } from '../../src/utils/zipUtils';
import { formatFileSize } from '../../src/utils/unitConverter';
import { PDFJS_WORKER_SCRIPT, PDFJS_LIB_SCRIPT } from '../../src/services/pdfViewerAssets';
import Header from '../../src/components/common/Header';
import { radius } from '../../src/theme';

const MAX_LOCAL_PDF_BYTES = 25 * 1024 * 1024; // 25 MB on-device safety limit

const getPdfViewerCacheFile = (isDark) =>
  `${FileSystem.cacheDirectory}ds_pdf_viewer_v3_${isDark ? 'dark' : 'light'}.html`;

const getDocxViewerCacheFile = (isDark) =>
  `${FileSystem.cacheDirectory}ds_docx_viewer_v1_${isDark ? 'dark' : 'light'}.html`;

const detectDocumentKind = (bytes, nameHint = '') => {
  const lowerName = (nameHint || '').toLowerCase();

  // Inspect leading bytes first (handles extensionless Android content:// URIs accurately)
  if (bytes && bytes.length >= 4) {
    // "%PDF"
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return 'pdf';
    }
    // Check for "%PDF" anywhere in first 1024 bytes (per PDF spec)
    const headLimit = Math.min(bytes.length - 4, 1024);
    for (let i = 0; i <= headLimit; i++) {
      if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) {
        return 'pdf';
      }
    }
    // ZIP container (".docx")
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      return 'docx';
    }
    // OLE2 Compound Binary (encrypted .docx or legacy .doc — parser gives exact classification)
    if (
      bytes.length >= 8 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0
    ) {
      return 'docx';
    }
  }

  if (lowerName.endsWith('.docx') || lowerName.endsWith('.doc')) return 'docx';
  if (lowerName.endsWith('.pdf')) return 'pdf';
  return 'unknown';
};

const classifyPdfError = (rawMessage = '') => {
  const msg = String(rawMessage || '');
  const lower = msg.toLowerCase();
  if (lower.includes('password') || lower.includes('encrypted') || lower.includes('need a password')) {
    return {
      title: 'Password required',
      message:
        'This PDF is protected by a password. Remove or unlock its password first to view it on your device.',
      icon: 'lock-closed-outline',
    };
  }
  if (lower.includes('invalid pdf') || lower.includes('corrupt') || lower.includes('xref') || lower.includes('missing')) {
    return {
      title: 'Damaged PDF file',
      message: 'This PDF appears corrupted or incomplete and cannot be displayed.',
      icon: 'alert-circle-outline',
    };
  }
  return {
    title: 'Could not open PDF',
    message: msg || 'Unable to render this PDF document on-device.',
    icon: 'alert-circle-outline',
  };
};

const buildPdfViewerHtml = (isDark) => {
  const bg = isDark ? '#0B0914' : '#F1EFF8';
  const cardBg = isDark ? '#1A142D' : '#FFFFFF';
  const textCol = isDark ? '#E9D5FF' : '#5B5576';
  const borderCol = isDark ? '#2D244D' : '#E2DCF2';

  return `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:" />
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      background: ${bg};
      color: ${textCol};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      width: 100%;
      min-height: 100%;
      overflow-x: auto;
      touch-action: pan-x pan-y pinch-zoom;
      -webkit-overflow-scrolling: touch;
    }
    #pages {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 12px 10px 36px 10px;
      gap: 14px;
      width: 100%;
      transform-origin: top center;
    }
    .page-wrap {
      background: ${cardBg};
      border: 1px solid ${borderCol};
      border-radius: 10px;
      box-shadow: 0 3px 12px rgba(15, 10, 35, 0.1);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      align-items: center;
      position: relative;
      max-width: 100%;
    }
    .page-badge {
      align-self: flex-start;
      font-size: 11px;
      font-weight: 700;
      padding: 5px 10px;
      opacity: 0.78;
    }
    canvas {
      display: block;
      background: #FFFFFF;
    }
    #status {
      text-align: center;
      padding: 40px 20px;
      font-size: 14px;
      font-weight: 600;
    }
  </style>
  <script>${PDFJS_WORKER_SCRIPT}</script>
  <script>${PDFJS_LIB_SCRIPT}</script>
</head>
<body>
  <div id="status">Preparing pages...</div>
  <div id="pages"></div>
  <script>
    (function () {
      var b64Chunks = [];
      var pdfDoc = null;
      var currentZoom = 1.0;
      var renderedSet = new Set();
      var renderingSet = new Set();
      var pageWraps = [];
      var observer = null;
      var renderGeneration = 0;

      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function base64ToUint8(b64) {
        var bin = atob(b64);
        var len = bin.length;
        var out = new Uint8Array(len);
        for (var i = 0; i < len; i++) {
          out[i] = bin.charCodeAt(i);
        }
        return out;
      }

      async function renderPage(pageNum, gen) {
        if (!pdfDoc || renderedSet.has(pageNum) || renderingSet.has(pageNum)) return;
        renderingSet.add(pageNum);
        try {
          var page = await pdfDoc.getPage(pageNum);
          if (gen !== renderGeneration) return;
          var wrap = pageWraps[pageNum - 1];
          if (!wrap) return;
          var canvas = wrap.querySelector('canvas');
          var baseVp = page.getViewport({ scale: 1 });
          var availWidth = Math.max(260, (window.innerWidth || 360) - 24);
          var fitScale = availWidth / baseVp.width;
          var cssScale = fitScale * currentZoom;
          var dpr = Math.min(window.devicePixelRatio || 2, 2.25);
          var renderScale = Math.min(cssScale * dpr, Math.sqrt(4000000 / (baseVp.width * baseVp.height)),
            8192 / Math.max(baseVp.width, baseVp.height));
          var renderVp = page.getViewport({ scale: renderScale });
          var cssWidth = Math.round(baseVp.width * cssScale);
          var cssHeight = Math.round(baseVp.height * cssScale);

          canvas.width = Math.max(1, Math.round(renderVp.width));
          canvas.height = Math.max(1, Math.round(renderVp.height));
          canvas.style.width = cssWidth + 'px';
          canvas.style.height = cssHeight + 'px';

          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
          page.cleanup();
          if (gen === renderGeneration) {
            renderedSet.add(pageNum);
          }
        } catch (err) {
          post({ type: 'warn', message: err && err.message ? err.message : 'Page render warning' });
        } finally {
          renderingSet.delete(pageNum);
        }
      }

      function setupPages(numPages) {
        renderGeneration += 1;
        var activeGen = renderGeneration;
        var container = document.getElementById('pages');
        container.innerHTML = '';
        pageWraps = [];
        renderedSet.clear();
        renderingSet.clear();

        if (observer) observer.disconnect();

        for (var i = 1; i <= numPages; i++) {
          var wrap = document.createElement('div');
          wrap.className = 'page-wrap';
          wrap.dataset.page = String(i);

          var badge = document.createElement('div');
          badge.className = 'page-badge';
          badge.textContent = 'Page ' + i + ' of ' + numPages;

          var canvas = document.createElement('canvas');
          wrap.appendChild(badge);
          wrap.appendChild(canvas);
          container.appendChild(wrap);
          pageWraps.push(wrap);
        }

        observer = new IntersectionObserver(function (entries) {
          if (activeGen !== renderGeneration) return;
          for (var k = 0; k < entries.length; k++) {
            var ent = entries[k];
            if (ent.isIntersecting) {
              var num = parseInt(ent.target.dataset.page, 10);
              post({ type: 'visible_page', page: num });
              renderPage(num, activeGen);
            } else {
              // Retain the CSS dimensions so scrolling stays stable.
              var old = Number(ent.target.dataset.page);
              if (renderedSet.delete(old)) {
                var surface = ent.target.querySelector('canvas');
                surface.width = surface.height = 1;
              }
            }
          }
        }, { rootMargin: '700px 0px' });

        pageWraps.forEach(function (w) { observer.observe(w); });

        renderPage(1, activeGen);
        if (numPages >= 2) renderPage(2, activeGen);
      }

      window.__ffResetPdf = function () {
        b64Chunks = [];
      };

      window.__ffPushPdfChunk = async function (chunk, isLast) {
        if (chunk) b64Chunks.push(chunk);
        if (!isLast) return;

        try {
          var full = b64Chunks.join('');
          b64Chunks = [];
          var bytes = base64ToUint8(full);
          full = null;

          var loadingTask = globalThis.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false });
          pdfDoc = await loadingTask.promise;
          document.getElementById('status').style.display = 'none';
          setupPages(pdfDoc.numPages);
          post({ type: 'loaded', numPages: pdfDoc.numPages });
        } catch (err) {
          var isPwd = (err && err.name === 'PasswordException') || /password/i.test((err && err.message) || '');
          document.getElementById('status').textContent = isPwd ? 'Password required' : 'Unable to open PDF';
          post({
            type: 'error',
            name: err && err.name ? err.name : '',
            message: isPwd ? 'Password required' : (err && err.message ? err.message : 'PDF render failed'),
          });
        }
      };

      window.__ffSetZoom = function (z) {
        currentZoom = Math.max(0.75, Math.min(3.0, z || 1.0));
        if (pdfDoc) {
          setupPages(pdfDoc.numPages);
        }
      };

      window.__ffGoToPage = function (pageNum) {
        if (!pdfDoc || !pageWraps.length) return;
        var target = Math.max(1, Math.min(pdfDoc.numPages, parseInt(pageNum, 10) || 1));
        var wrap = pageWraps[target - 1];
        if (wrap) {
          wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
          renderPage(target, renderGeneration);
          if (target + 1 <= pdfDoc.numPages) renderPage(target + 1, renderGeneration);
          if (target - 1 >= 1) renderPage(target - 1, renderGeneration);
          post({ type: 'visible_page', page: target });
        }
      };

      // Smooth two-finger pinch zoom assist on canvas
      var pinchStartDist = 0;
      var pinchStartZoom = 1.0;
      var pinchActive = false;
      function getTouchDist(t) {
        var dx = t[0].clientX - t[1].clientX;
        var dy = t[0].clientY - t[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
      }
      document.addEventListener('touchstart', function (e) {
        if (e.touches && e.touches.length === 2) {
          pinchActive = true;
          pinchStartDist = getTouchDist(e.touches);
          pinchStartZoom = currentZoom;
        }
      }, { passive: true });
      document.addEventListener('touchend', function (e) {
        if (pinchActive && (!e.touches || e.touches.length < 2)) {
          pinchActive = false;
          if (pinchStartDist > 0 && e.changedTouches && e.changedTouches.length) {
            post({ type: 'zoom_sync', zoom: currentZoom });
          }
        }
      }, { passive: true });
      document.addEventListener('touchmove', function (e) {
        if (pinchActive && e.touches && e.touches.length === 2 && pinchStartDist > 10) {
          var ratio = getTouchDist(e.touches) / pinchStartDist;
          var nextZ = Math.max(0.75, Math.min(3.0, Math.round(pinchStartZoom * ratio * 10) / 10));
          if (Math.abs(nextZ - currentZoom) >= 0.2) {
            currentZoom = nextZ;
            var el = document.getElementById('pages');
            if (el) el.style.opacity = '0.96';
            clearTimeout(window.__ffPinchTimer);
            window.__ffPinchTimer = setTimeout(function () {
              if (el) el.style.opacity = '1';
              window.__ffSetZoom(currentZoom);
              post({ type: 'zoom_sync', zoom: currentZoom });
            }, 140);
          }
        }
      }, { passive: true });

      post({ type: 'viewer_ready' });
    })();
  </script>
</body>
</html>`;
};

export default function DocumentViewerScreen() {
  const { theme, isDark } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const webViewRef = useRef(null);

  const fileUri = typeof params?.uri === 'string' ? params.uri : '';
  const fileName =
    typeof params?.name === 'string' && params.name.trim()
      ? params.name.trim()
      : extractFileNameFromUri(fileUri, 'Document');

  const [docType, setDocType] = useState('loading'); // 'loading' | 'pdf' | 'docx' | 'error'
  useEffect(() => {
    // Older versions left rendered document text in the app cache.
    for (const dark of [true, false]) {
      FileSystem.deleteAsync(getDocxViewerCacheFile(dark), { idempotent: true }).catch(() => {});
    }
  }, []);
  const [docxHtml, setDocxHtml] = useState(null);
  const [viewerHtmlUri, setViewerHtmlUri] = useState(null);
  const [meta, setMeta] = useState({ sizeFormatted: '', pageCount: 1 });
  const [docxNotice, setDocxNotice] = useState('');
  const [rendering, setRendering] = useState(true);
  const [errorInfo, setErrorInfo] = useState(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState(1.0);
  const [jumpModalOpen, setJumpModalOpen] = useState(false);
  const [jumpInput, setJumpInput] = useState('');

  const pdfBase64Ref = useRef('');
  const streamedFileRef = useRef('');
  const viewerReadyRef = useRef(false);

  useEffect(() => {
    let active = true;

    (async () => {
      if (!fileUri) {
        setDocType('error');
        setErrorInfo({
          title: 'No document selected',
          message: 'Choose a PDF or Word (.docx) file from your device to open it.',
          icon: 'document-outline',
        });
        setRendering(false);
        return;
      }

      setDocType('loading');
      setDocxHtml(null);
      setViewerHtmlUri(null);
      setRendering(true);
      setErrorInfo(null);
      setDocxNotice('');
      setCurrentPage(1);
      pdfBase64Ref.current = '';
      streamedFileRef.current = '';
      viewerReadyRef.current = false;

      try {
        const expectedExt = fileName.toLowerCase().endsWith('.docx')
          ? '.docx'
          : fileName.toLowerCase().endsWith('.doc')
          ? '.doc'
          : '';
        const info = await FileSystem.getInfoAsync(fileUri).catch(() => null);
        if (info?.size > MAX_LOCAL_PDF_BYTES) {
          throw { title: 'Document too large', message: 'Preview supports files up to 25 MB. Try a smaller document.', icon: 'resize-outline' };
        }
        const bytes = await readFileAsUint8Array(fileUri, expectedExt);

        if (!active) return;

        if (!bytes || bytes.length === 0) {
          throw {
            title: 'Empty or unreadable file',
            message: 'This file is empty or cannot be accessed from storage.',
            icon: 'alert-circle-outline',
          };
        }

        const sizeFormatted = formatFileSize(bytes.length);
        const kind = detectDocumentKind(bytes, fileName);

        if (kind === 'unknown') {
          throw {
            title: 'Unsupported file format',
            message:
              'DocSahayak Document Viewer supports PDF (.pdf) and Microsoft Word (.docx) files on your device.',
            icon: 'document-lock-outline',
          };
        }

        if (kind === 'docx') {
          setDocType('docx');
          setMeta({ sizeFormatted, pageCount: null });

          const parsed = parseDocxToHtml(bytes, { isDark });
          if (!active) return;

          setDocxHtml(parsed.html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`));
          setDocxNotice(parsed.hasUnsupportedFeatures ? parsed.noticeMessage : '');

          setRendering(false);
          return;
        }

        // PDF flow (100% on-device)
        if (bytes.length > MAX_LOCAL_PDF_BYTES) {
          const sizeMb = (bytes.length / (1024 * 1024)).toFixed(1);
          throw {
            title: 'PDF is too large',
            message: `This PDF is ${sizeMb} MB (on-device viewer limit is 25 MB). Try compressing or splitting pages first, or open with another app via Share.`,
            icon: 'resize-outline',
          };
        }

        setDocType('pdf');
        const inspected = await inspectPdfDocument(fileUri, { bytes });
        if (!active) return;

        setMeta({
          sizeFormatted: inspected?.sizeFormatted || sizeFormatted,
          pageCount: inspected?.pageCount || 1,
        });
        setTotalPages(inspected?.pageCount || 1);

        pdfBase64Ref.current = uint8ToBase64(bytes);

        const targetPdfHtmlUri = getPdfViewerCacheFile(isDark);
        await FileSystem.writeAsStringAsync(targetPdfHtmlUri, buildPdfViewerHtml(isDark), {
          encoding: FileSystem.EncodingType.UTF8,
        });
        if (!active) return;

        setViewerHtmlUri(`${targetPdfHtmlUri}?t=${Date.now()}`);
      } catch (err) {
        if (!active) return;
        setDocType('error');
        setRendering(false);

        if (err?.title && err?.message) {
          setErrorInfo({
            title: err.title,
            message: err.message,
            icon:
              err.code === 'PASSWORD_PROTECTED'
                ? 'lock-closed-outline'
                : err.code === 'FILE_TOO_LARGE'
                ? 'resize-outline'
                : 'alert-circle-outline',
          });
        } else {
          setErrorInfo(classifyPdfError(err?.message || 'Unable to load this file on your device.'));
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [fileUri, fileName, isDark]);

  const streamPdfIntoWebView = () => {
    if (docType !== 'pdf' || !webViewRef.current || !pdfBase64Ref.current) return;
    if (streamedFileRef.current === `${fileUri}:${viewerHtmlUri}`) return;

    const cleanB64 = pdfBase64Ref.current;
    streamedFileRef.current = `${fileUri}:${viewerHtmlUri}`;

    webViewRef.current.injectJavaScript('window.__ffResetPdf && window.__ffResetPdf(); true;');
    const chunkSize = 160000;
    for (let offset = 0; offset < cleanB64.length; offset += chunkSize) {
      const slice = cleanB64.slice(offset, offset + chunkSize);
      const isLast = offset + chunkSize >= cleanB64.length;
      webViewRef.current?.injectJavaScript(
        `window.__ffPushPdfChunk && window.__ffPushPdfChunk("${slice}", ${isLast}); true;`
      );
    }
  };

  const handleWebViewMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'viewer_ready') {
        viewerReadyRef.current = true;
        streamPdfIntoWebView();
      } else if (msg.type === 'loaded') {
        pdfBase64Ref.current = '';
        setTotalPages(msg.numPages || meta?.pageCount || 1);
        setRendering(false);
        setErrorInfo(null);
      } else if (msg.type === 'visible_page' && msg.page) {
        setCurrentPage(msg.page);
      } else if (msg.type === 'zoom_sync' && msg.zoom) {
        setZoom(Number(msg.zoom));
      } else if (msg.type === 'error') {
        setErrorInfo(classifyPdfError(msg.message));
        setDocType('error');
        setRendering(false);
      }
    } catch {}
  };

  const updateZoom = (nextZoom) => {
    const clamped = Math.max(0.75, Math.min(3.0, Number(nextZoom.toFixed(2))));
    setZoom(clamped);
    webViewRef.current?.injectJavaScript(
      `window.__ffSetZoom && window.__ffSetZoom(${clamped}); true;`
    );
  };

  const jumpToPage = (targetPage) => {
    const clamped = Math.max(1, Math.min(totalPages, parseInt(targetPage, 10) || 1));
    setCurrentPage(clamped);
    setJumpModalOpen(false);
    setJumpInput('');
    webViewRef.current?.injectJavaScript(
      `window.__ffGoToPage && window.__ffGoToPage(${clamped}); true;`
    );
  };

  const handleShare = async () => {
    if (!fileUri) return;
    try {
      const isDocx = docType === 'docx' || fileName.toLowerCase().endsWith('.docx');
      const mime = isDocx
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';
      await shareFile(fileUri, mime, `Save or Share ${fileName}`);
    } catch (err) {
      Alert.alert('Share failed', err.message || 'Unable to open system share sheet.');
    }
  };

  const handlePrintPreview = async () => {
    if (!fileUri) return;
    try {
      await Print.printAsync({ uri: fileUri });
    } catch (err) {
      Alert.alert('Print preview', err.message || 'Print preview unavailable for this file.');
    }
  };

  const subtitleText =
    docType === 'pdf'
      ? `PDF · ${totalPages} ${totalPages === 1 ? 'page' : 'pages'}${meta.sizeFormatted ? ` · ${meta.sizeFormatted}` : ''}`
      : docType === 'docx'
      ? `Word document${meta.sizeFormatted ? ` · ${meta.sizeFormatted}` : ''} · On-device`
      : 'Opening on your device…';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Stack.Screen options={{ headerShown: false, presentation: 'card' }} />

      <Header
        title={fileName}
        subtitle={subtitleText}
        showBack
        rightAction={
          docType === 'pdf' ? (
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: '/studio/pdf-split',
                    params: { uri: fileUri, name: fileName },
                  })
                }
                style={[styles.headerActionBtn, { backgroundColor: theme.surfaceSubtle }]}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              >
                <Ionicons name="cut-outline" size={17} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handlePrintPreview}
                style={[styles.headerActionBtn, { backgroundColor: theme.surfaceSubtle }]}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              >
                <Ionicons name="print-outline" size={17} color={theme.text} />
              </TouchableOpacity>
            </View>
          ) : null
        }
      />

      <View style={styles.viewerStage}>
        {/* PDF Page Indicator + Jump to Page + Zoom */}
        {docType === 'pdf' && !errorInfo && (
          <View style={[styles.toolbarBar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
            <TouchableOpacity
              onPress={() => {
                setJumpInput(String(currentPage));
                setJumpModalOpen(true);
              }}
              activeOpacity={0.78}
              style={[styles.pageCountPill, { backgroundColor: theme.badgeBg }]}
            >
              <Text style={[styles.pageCountText, { color: theme.primary }]}>
                Page {currentPage} / {totalPages}
              </Text>
              <Text style={[styles.jumpHintText, { color: theme.primary }]}>Jump</Text>
              <Ionicons name="chevron-down" size={12} color={theme.primary} />
            </TouchableOpacity>

            <View style={styles.zoomControls}>
              <TouchableOpacity
                onPress={() => updateZoom(zoom - 0.25)}
                style={[styles.zoomBtn, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Ionicons name="remove" size={16} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => updateZoom(1.0)}
                style={[styles.zoomResetBtn, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Text style={[styles.zoomValueText, { color: theme.text }]}>
                  {Math.round(zoom * 100)}%
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => updateZoom(zoom + 0.25)}
                style={[styles.zoomBtn, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Ionicons name="add" size={16} color={theme.text} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* DOCX Unsupported Formatting Notice */}
        {docType === 'docx' && !errorInfo && Boolean(docxNotice) && (
          <View style={[styles.docxNoticeBanner, { backgroundColor: isDark ? '#2E2312' : '#FEF3C7', borderBottomColor: theme.border }]}>
            <View style={styles.docxNoticeTopRow}>
              <Ionicons name="information-circle-outline" size={16} color="#D97706" />
              <Text style={[styles.docxNoticeText, { color: isDark ? '#FDE68A' : '#92400E' }]} numberOfLines={2}>
                {docxNotice}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: '/studio/docx-to-pdf',
                  params: { uri: fileUri, name: fileName },
                })
              }
              activeOpacity={0.82}
              style={[styles.docxNoticeCta, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.docxNoticeCtaText}>Convert to PDF to see exact layout</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Content WebView or Error State */}
        {errorInfo ? (
          <View style={styles.centerState}>
            <View style={[styles.errorIconCircle, { backgroundColor: isDark ? '#2B1E34' : '#FEE2E2' }]}>
              <Ionicons name={errorInfo.icon || 'alert-circle-outline'} size={34} color={theme.danger} />
            </View>
            <Text style={[styles.errorTitle, { color: theme.text }]}>{errorInfo.title}</Text>
            <Text style={[styles.errorMessage, { color: theme.textSecondary }]}>{errorInfo.message}</Text>

            <View style={styles.fallbackBtnRow}>
              {fileName.toLowerCase().endsWith('.doc') && (
                <TouchableOpacity
                  onPress={() =>
                    router.push({
                      pathname: '/studio/docx-to-pdf',
                      params: { uri: fileUri, name: fileName },
                    })
                  }
                  style={[styles.fallbackBtn, { backgroundColor: theme.primary }]}
                >
                  <Ionicons name="document-text-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.fallbackBtnText}>Word to PDF</Text>
                </TouchableOpacity>
              )}
              {Boolean(fileUri) && (
                <TouchableOpacity
                  onPress={handleShare}
                  style={[styles.fallbackBtn, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}
                >
                  <Ionicons name="share-outline" size={16} color={theme.text} />
                  <Text style={[styles.fallbackBtnText, { color: theme.text }]}>Share</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ) : viewerHtmlUri || docxHtml ? (
          <View style={styles.webViewWrap}>
            <WebView
              ref={webViewRef}
              key={docType}
              source={docxHtml ? { html: docxHtml } : { uri: viewerHtmlUri }}
              onShouldStartLoadWithRequest={({ url }) => url === 'about:blank' || (!docxHtml && url === viewerHtmlUri)}
              style={styles.webView}
              originWhitelist={['*']}
              javaScriptEnabled={!docxHtml}
              domStorageEnabled={false}
              allowFileAccess={!docxHtml}
              allowFileAccessFromFileURLs={false}
              allowUniversalAccessFromFileURLs={false}
              mixedContentMode="never"
              scalesPageToFit
              builtInZoomControls
              displayZoomControls={false}
              onMessage={handleWebViewMessage}
              onError={(e) => {
                setErrorInfo({
                  title: 'Viewer error',
                  message: e?.nativeEvent?.description || 'Unable to load on-device document view.',
                  icon: 'alert-circle-outline',
                });
                setDocType('error');
                setRendering(false);
              }}
              onRenderProcessGone={() => {
                setErrorInfo({
                  title: 'Viewer stopped',
                  message: 'The document renderer ran low on memory. Try splitting large files first.',
                  icon: 'alert-circle-outline',
                });
                setDocType('error');
                setRendering(false);
              }}
            />

            {rendering && (
              <View style={[styles.loadingOverlay, { backgroundColor: theme.background }]}>
                <ActivityIndicator size="large" color={theme.primary} />
                <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
                  Opening document on your device...
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.centerState, { backgroundColor: theme.background }]}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              Reading document on your device...
            </Text>
          </View>
        )}

        {/* Bottom Bar Actions (Zero re-picking, zero ads) */}
        {docType === 'pdf' && !errorInfo && (
          <View style={[styles.bottomBar, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: '/studio/pdf-to-docx',
                  params: { uri: fileUri, name: fileName },
                })
              }
              style={[styles.bottomActionPill, { backgroundColor: theme.surfaceSubtle }]}
            >
              <Ionicons name="swap-horizontal" size={15} color="#2563EB" />
              <Text style={[styles.bottomActionText, { color: theme.text }]} numberOfLines={1}>
                Convert to Word
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: '/studio/pdf-compress',
                  params: { uri: fileUri, name: fileName },
                })
              }
              style={[styles.bottomActionPill, { backgroundColor: theme.surfaceSubtle }]}
            >
              <Ionicons name="contract-outline" size={15} color="#059669" />
              <Text style={[styles.bottomActionText, { color: theme.text }]} numberOfLines={1}>
                Compress
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleShare}
              style={[styles.bottomActionPill, { backgroundColor: theme.primary, flex: 0.72 }]}
            >
              <Ionicons name="share-outline" size={15} color="#FFFFFF" />
              <Text style={[styles.bottomActionText, { color: '#FFFFFF' }]}>Share</Text>
            </TouchableOpacity>
          </View>
        )}

        {docType === 'docx' && !errorInfo && (
          <View style={[styles.bottomBar, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: '/studio/docx-to-pdf',
                  params: { uri: fileUri, name: fileName },
                })
              }
              style={[styles.bottomActionPill, { backgroundColor: theme.primary }]}
            >
              <Ionicons name="document-text-outline" size={15} color="#FFFFFF" />
              <Text style={[styles.bottomActionText, { color: '#FFFFFF' }]}>Convert to PDF</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleShare}
              style={[styles.bottomActionPill, { backgroundColor: theme.surfaceSubtle, flex: 0.7 }]}
            >
              <Ionicons name="share-outline" size={15} color={theme.text} />
              <Text style={[styles.bottomActionText, { color: theme.text }]}>Share</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Jump to Page Modal */}
      <Modal
        visible={jumpModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setJumpModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.jumpCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.jumpTitle, { color: theme.text }]}>Jump to page</Text>
            <Text style={[styles.jumpSub, { color: theme.textSecondary }]}>
              Enter a page number from 1 to {totalPages}
            </Text>

            <TextInput
              value={jumpInput}
              onChangeText={setJumpInput}
              keyboardType="number-pad"
              autoFocus
              selectTextOnFocus
              placeholder={`1 – ${totalPages}`}
              placeholderTextColor={theme.textMuted}
              style={[
                styles.jumpTextInput,
                {
                  backgroundColor: theme.surfaceSubtle,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
              onSubmitEditing={() => jumpToPage(jumpInput)}
            />

            {totalPages > 2 && (
              <View style={styles.jumpQuickRow}>
                {[
                  { label: 'First (1)', p: 1 },
                  { label: `Mid (${Math.ceil(totalPages / 2)})`, p: Math.ceil(totalPages / 2) },
                  { label: `Last (${totalPages})`, p: totalPages },
                ].map((q) => (
                  <TouchableOpacity
                    key={q.label}
                    onPress={() => jumpToPage(q.p)}
                    style={[styles.jumpQuickChip, { backgroundColor: theme.surfaceSubtle }]}
                  >
                    <Text style={[styles.jumpQuickText, { color: theme.text }]}>{q.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.jumpActions}>
              <TouchableOpacity
                onPress={() => setJumpModalOpen(false)}
                style={[styles.jumpActionBtn, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Text style={[styles.jumpActionText, { color: theme.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => jumpToPage(jumpInput)}
                style={[styles.jumpActionBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.jumpActionText, { color: '#FFFFFF' }]}>Go to page</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  headerActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerStage: {
    flex: 1,
  },
  toolbarBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  pageCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  pageCountText: {
    fontSize: 12,
    fontWeight: '700',
  },
  jumpHintText: {
    fontSize: 11,
    fontWeight: '600',
    opacity: 0.85,
  },
  zoomControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  zoomBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomResetBtn: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomValueText: {
    fontSize: 12,
    fontWeight: '700',
  },
  docxNoticeBanner: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
    gap: 8,
  },
  docxNoticeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  docxNoticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  docxNoticeCta: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  docxNoticeCtaText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  webViewWrap: {
    flex: 1,
    position: 'relative',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  errorIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },
  fallbackBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  fallbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  fallbackBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  bottomBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  bottomActionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  bottomActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 10, 35, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  jumpCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 18,
    padding: 18,
  },
  jumpTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  jumpSub: {
    fontSize: 12.5,
    marginTop: 4,
    marginBottom: 12,
  },
  jumpTextInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  jumpQuickRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  jumpQuickChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  jumpQuickText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  jumpActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  jumpActionBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  jumpActionText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
