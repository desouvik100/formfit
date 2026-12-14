import React, { useRef, forwardRef, useImperativeHandle } from 'react';
import { View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

const PROCESSOR_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<script>
  function postResult(id, payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ id, ...payload }));
    }
  }

  function loadImage(dataUri) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode image on canvas'));
      img.src = dataUri;
    });
  }

  // Estimate smooth background illumination via downsampled low-pass grid
  // Eliminates uneven phone shadows across paper without erasing thin pen strokes
  function computeLocalBackground(srcData, w, h) {
    const gridW = Math.max(8, Math.min(36, Math.round(w / 10)));
    const gridH = Math.max(6, Math.min(28, Math.round(h / 10)));
    const bgGrid = new Float32Array(gridW * gridH);

    for (let gy = 0; gy < gridH; gy++) {
      const y0 = Math.floor((gy / gridH) * h);
      const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) / gridH) * h));
      for (let gx = 0; gx < gridW; gx++) {
        const x0 = Math.floor((gx / gridW) * w);
        const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) / gridW) * w));
        // Use high-percentile (brightest paper) estimate in each cell so dark ink strokes don't pull down bg
        let sumTop = 0;
        let maxLuma = 128;
        let cnt = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const idx = (y * w + x) * 4;
            const l = 0.299 * srcData[idx] + 0.587 * srcData[idx + 1] + 0.114 * srcData[idx + 2];
            if (l > maxLuma) maxLuma = l;
            sumTop += l;
            cnt++;
          }
        }
        const mean = cnt > 0 ? sumTop / cnt : 220;
        bgGrid[gy * gridW + gx] = Math.max(95, mean * 0.35 + maxLuma * 0.65);
      }
    }
    return { bgGrid, gridW, gridH };
  }

  function sampleBg(bgInfo, x, y, w, h) {
    const fx = Math.max(0, Math.min(bgInfo.gridW - 1.001, (x / Math.max(1, w - 1)) * (bgInfo.gridW - 1)));
    const fy = Math.max(0, Math.min(bgInfo.gridH - 1.001, (y / Math.max(1, h - 1)) * (bgInfo.gridH - 1)));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const gw = bgInfo.gridW;
    const g = bgInfo.bgGrid;
    const c00 = g[y0 * gw + x0];
    const c10 = g[y0 * gw + x0 + 1];
    const c01 = g[(y0 + 1) * gw + x0];
    const c11 = g[(y0 + 1) * gw + x0 + 1];
    return (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty;
  }

  async function handleCommand(cmd) {
    const { id, action, params } = cmd;
    try {
      const dataUri = 'data:' + (params.mimeType || 'image/jpeg') + ';base64,' + params.base64;
      const img = await loadImage(dataUri);
      const w = Math.max(1, Math.round(params.targetWidth || img.width));
      const h = Math.max(1, Math.round(params.targetHeight || img.height));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      if (action === 'cleanSignature') {
        // Fill neutral paper margin first so aspect-preserving contain fit blends cleanly
        ctx.fillStyle = params.invert ? '#0F0F12' : '#FFFFFF';
        ctx.fillRect(0, 0, w, h);

        // Preserve signature handwriting aspect ratio (no stretching)
        const scale = Math.min(w / img.width, h / img.height);
        const drawW = Math.max(1, img.width * scale);
        const drawH = Math.max(1, img.height * scale);
        const dx = (w - drawW) / 2;
        const dy = (h - drawH) / 2;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, dx, dy, drawW, drawH);

        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        const threshVal = typeof params.threshold === 'number' ? params.threshold : 60;
        // Cutoff ratio 0.62 .. 0.92 relative to local paper brightness
        const bgRatioCutoff = Math.max(0.58, Math.min(0.93, 1.0 - (threshVal - 10) * 0.0042));
        const gain = params.contrast === 'maximum' ? 3.2 : params.contrast === 'high' ? 2.1 : 1.4;

        if (!params.invert) {
          const bgInfo = computeLocalBackground(data, w, h);
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              const localBg = sampleBg(bgInfo, x, y, w, h);
              const ratio = Math.min(1, luma / localBg);

              let out;
              if (ratio >= bgRatioCutoff) {
                out = 255;
              } else {
                const norm = ratio / bgRatioCutoff;
                out = Math.max(0, Math.min(255, Math.round(Math.pow(norm, gain) * 195)));
              }
              data[i] = out;
              data[i + 1] = out;
              data[i + 2] = out;
              data[i + 3] = 255;
            }
          }
        } else {
          const cutoffLuma = Math.max(90, Math.min(220, 255 - Math.round(threshVal * 1.4)));
          for (let i = 0; i < data.length; i += 4) {
            const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            let out;
            if (luma <= 255 - cutoffLuma) {
              out = 255; // clean white paper background after inversion
            } else {
              const darkNorm = Math.max(0, (255 - luma) / Math.max(1, cutoffLuma));
              out = Math.max(0, Math.min(255, Math.round(Math.pow(darkNorm, gain) * 200)));
            }
            data[i] = out;
            data[i + 1] = out;
            data[i + 2] = out;
            data[i + 3] = 255;
          }
        }

        ctx.putImageData(imgData, 0, 0);
        const outUrl = canvas.toDataURL('image/jpeg', 0.96);
        postResult(id, { ok: true, base64: outUrl.split(',')[1] });
        return;
      }

      if (action === 'padWithBackground') {
        ctx.fillStyle = params.backgroundColor || '#FFFFFF';
        ctx.fillRect(0, 0, w, h);

        const scale = Math.min(w / img.width, h / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (w - drawW) / 2;
        const dy = (h - drawH) / 2;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, dx, dy, drawW, drawH);

        const outMime = params.outputFormat === 'png' ? 'image/png' : 'image/jpeg';
        const outUrl = canvas.toDataURL(outMime, params.quality || 0.92);
        postResult(id, { ok: true, base64: outUrl.split(',')[1] });
        return;
      }

      postResult(id, { ok: false, error: 'Unknown action: ' + action });
    } catch (err) {
      postResult(id, { ok: false, error: err && err.message ? err.message : 'Canvas processing error' });
    }
  }

  document.addEventListener('message', (e) => {
    try { handleCommand(JSON.parse(e.data)); } catch {}
  });
  window.addEventListener('message', (e) => {
    try { handleCommand(JSON.parse(e.data)); } catch {}
  });

  if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'bridge_ready' }));
  }
</script>
</body>
</html>`;

/**
 * Minimal hidden WebView providing real Canvas 2D pixel processing (adaptive signature ink cleaning & fit padding)
 * Positioned inside viewport at 2x2 opacity 0.01 so Android never suspends Chromium JS execution.
 */
const ImageFilterBridge = forwardRef((props, ref) => {
  const webViewRef = useRef(null);
  const pendingRef = useRef(new Map());
  const readyRef = useRef(false);

  const waitUntilReady = async (maxWaitMs = 2500) => {
    if (readyRef.current && webViewRef.current) return true;
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      if (readyRef.current && webViewRef.current) return true;
      await new Promise((r) => setTimeout(r, 60));
    }
    return !!(readyRef.current && webViewRef.current);
  };

  const runAction = async (action, params, timeoutMs = 6000) => {
    const ready = await waitUntilReady(2500);
    if (!ready) {
      throw new Error('Canvas processor not ready');
    }

    return new Promise((resolve, reject) => {
      const id = `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const timer = setTimeout(() => {
        pendingRef.current.delete(id);
        reject(new Error('Canvas processing timed out'));
      }, timeoutMs);

      pendingRef.current.set(id, { resolve, reject, timer });

      const payload = JSON.stringify({ id, action, params });
      webViewRef.current.injectJavaScript(
        `window.postMessage(${JSON.stringify(payload)}, '*'); true;`
      );
    });
  };

  useImperativeHandle(ref, () => ({
    cleanSignature: (params) => runAction('cleanSignature', params),
    padWithBackground: (params) => runAction('padWithBackground', params),
  }));

  const handleMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'bridge_ready') {
        readyRef.current = true;
        return;
      }

      const pending = pendingRef.current.get(msg.id);
      if (!pending) return;

      clearTimeout(pending.timer);
      pendingRef.current.delete(msg.id);

      if (msg.ok) {
        pending.resolve({ base64: msg.base64 });
      } else {
        pending.reject(new Error(msg.error || 'Canvas processing failed'));
      }
    } catch {}
  };

  return (
    <View style={styles.hiddenContainer} pointerEvents="none">
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: PROCESSOR_HTML }}
        javaScriptEnabled
        onLoadEnd={() => {
          readyRef.current = true;
        }}
        onMessage={handleMessage}
        style={styles.hiddenWebView}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  hiddenContainer: {
    position: 'absolute',
    width: 2,
    height: 2,
    opacity: 0.01,
    right: 0,
    bottom: 0,
  },
  hiddenWebView: {
    width: 2,
    height: 2,
  },
});

export default ImageFilterBridge;
