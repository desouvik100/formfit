import DownloadAction from '../../src/components/common/DownloadAction';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { requireOptionalNativeModule } from 'expo';
import { useRouter } from 'expo-router';
import * as FS from 'expo-file-system/legacy';
import * as Picker from 'expo-image-picker';
import * as Manipulator from 'expo-image-manipulator';
import Header from '../../src/components/common/Header';
import Button from '../../src/components/common/Button';
import { useTheme } from '../../src/context/ThemeContext';
import { useStorage } from '../../src/context/StorageContext';
import { useLanguage } from '../../src/context/Language';
import {
  saveExportedFile,
  readFileAsUint8Array,
  deleteLocalFile,
  shareFile,
} from '../../src/utils/fileUtils';
import { pickPdfFiles, writePdfToFile } from '../../src/services/pdfEngine';
import { compressImageToTarget } from '../../src/services/imageCompressor';
import { markPdf } from '../../src/services/pdfMarks';

const native = requireOptionalNativeModule('DocSahayakTools');
const tools = [
  ['batch', 'images-outline', 'Batch compress', 'Save up to 8 photos as JPG, one at a time.'],
  ['watermark', 'water-outline', 'Watermark PDF', 'Add a light diagonal label to every page.'],
  [
    'sign',
    'pencil-outline',
    'Place signature',
    'Place a signature image on the last page. This does not digitally certify a PDF.',
  ],
  [
    'scan',
    'scan-outline',
    'Scan to PDF',
    'Scan up to 12 pages with Google Play services. First use may require a download.',
    true,
  ],
  [
    'ocr',
    'text-outline',
    'Read text',
    'Recognize printed Latin text from a photo. Review before copying.',
    true,
  ],
  [
    'portrait',
    'person-outline',
    'Remove background',
    'Create a transparent portrait PNG. Inspect hair and edges before using it.',
    true,
  ],
  [
    'mask',
    'eye-off-outline',
    'Mask ID photo',
    'Draw a box over sensitive digits. Also cover QR codes and any repeated numbers. This creates a local copy, not an official Masked Aadhaar.',
    true,
  ],
  [
    'protect',
    'lock-closed-outline',
    'Password protect PDF',
    'Save a password-protected copy. Keep your password safe. The original is unchanged.',
    true,
  ],
];

async function prepare(asset, edge = 2000) {
  const actions =
    Math.max(asset.width, asset.height) > edge
      ? [{ resize: asset.width > asset.height ? { width: edge } : { height: edge } }]
      : [];
  return Manipulator.manipulateAsync(asset.uri, actions, {
    format: Manipulator.SaveFormat.JPEG,
    compress: 1,
  });
}

function MaskPicker({ asset, box, setBox }) {
  const start = useRef(null);
  const [layout, setLayout] = useState(null);
  const point = (e) =>
    ['X', 'Y'].map((axis, i) =>
      Math.min(
        1,
        Math.max(0, e.nativeEvent['location' + axis] / (i ? layout.height : layout.width)),
      ),
    );
  function update(e) {
    if (!start.current) return;
    const [x, y] = point(e),
      [a, b] = start.current;
    setBox({ x: Math.min(a, x), y: Math.min(b, y), w: Math.abs(a - x), h: Math.abs(b - y) });
  }
  return (
    <View
      style={{ aspectRatio: asset.width / asset.height, width: '100%' }}
      onLayout={(e) => setLayout(e.nativeEvent.layout)}
      onStartShouldSetResponder={() => !!layout}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        start.current = point(e);
        setBox(null);
      }}
      onResponderMove={update}
      onResponderRelease={update}
    >
      <Image
        pointerEvents="none"
        source={{ uri: asset.uri }}
        style={StyleSheet.absoluteFill}
        resizeMode="stretch"
      />
      {box && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            backgroundColor: 'black',
            left: box.x * layout.width,
            top: box.y * layout.height,
            width: box.w * layout.width,
            height: box.h * layout.height,
          }}
        />
      )}
    </View>
  );
}

export default function Toolbox() {
  const { theme } = useTheme(),
    { t } = useLanguage(),
    { addRecentFile } = useStorage(),
    router = useRouter();
  const [key, setKey] = useState('batch'),
    [value, setValue] = useState('50'),
    [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [ocr, setOcr] = useState('');
  const [outputs, setOutputs] = useState([]);
  const [result, setResult] = useState(null),
    [mask, setMask] = useState(null),
    [box, setBox] = useState(null);
  const lock = useRef(false),
    stop = useRef(false),
    temporary = useRef(new Set());
  const tool = tools.find((row) => row[0] === key);
  const remember = (uri) => {
    temporary.current.add(uri);
    return uri;
  };
  function cleanup() {
    for (const uri of temporary.current) deleteLocalFile(uri).catch(() => {});
    temporary.current.clear();
  }
  useEffect(
    () => () => {
      stop.current = true;
      cleanup();
    },
    [],
  );
  function select(next) {
    if (lock.current) return;
    cleanup();
    setKey(next);
    setValue(next === 'batch' ? '50' : '');
    setMessage('');
    setOutputs([]);
    setResult(null);
    setOcr('');
    setMask(null);
    setBox(null);
  }
  async function save(uri, format) {
    if (stop.current) return;
    const saved = await saveExportedFile(uri, 'docsahayak_' + key, format);
    if (!saved.sizeBytes) throw new Error('No output. Check storage.');
    const item = await addRecentFile({ ...saved, format, tool: key, displayName: tool[2] });
    setResult(item);
    setOutputs(prev => key === 'batch' ? [...prev, item] : [item]);
    setMessage(saved.sizeFormatted);
    return item;
  }
  async function run() {
    if (lock.current) return;
    lock.current = true;
    stop.current = false;
    setBusy(true);
    setOutputs([]);
    setResult(null);
    setMessage('');
    setOcr('');
    try {
      if (key === 'scan') {
        const uri = await native.scan();
        if (uri) await save(uri, 'pdf');
      } else if (['watermark', 'sign', 'protect'].includes(key)) {
        if (key === 'protect' && (value.length < 8 || value.length > 64))
          throw new Error('Use 8–64 characters.');
        if (key === 'watermark' && !value.trim()) throw new Error('Enter your watermark first.');
        const [file] = await pickPdfFiles(false);
        if (!file) return;
        if ((await FS.getInfoAsync(file.uri)).size > 15 * 1024 * 1024)
          throw new Error('Choose a PDF up to 15 MB.');
        if (key === 'protect') {
          await save(remember(await native.protect(file.uri, value)), 'pdf');
          setValue('');
        } else {
          let signature;
          if (key === 'sign') {
            const pick = await Picker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: false,
              quality: 1,
            });
            if (pick.canceled) return;
            const jpg = await prepare(pick.assets[0], 900);
            signature = await readFileAsUint8Array(remember(jpg.uri), '.jpg');
          }
          const bytes = await markPdf(await readFileAsUint8Array(file.uri, '.pdf'), {
            text: value.trim(),
            signature,
            corner: left ? 'left' : 'right',
          });
          const uri = remember(FS.cacheDirectory + 'marked_' + Date.now() + '.pdf');
          await writePdfToFile(uri, bytes);
          await save(uri, 'pdf');
        }
      } else if (key === 'mask' && mask) {
        if (!box || box.w < 0.01 || box.h < 0.01)
          throw new Error('Drag across the digits to cover them.');
        const output = remember(await native.mask(mask.uri, box.x, box.y, box.w, box.h));
        setMask({ ...mask, uri: output, redacted: true });
        setBox(null);
        setMessage('Review the image. Draw another box if needed, then save.');
      } else {
        const batch = key === 'batch',
          limit = Number(value);
        if (batch && (!Number.isInteger(limit) || limit < 5 || limit > 2000))
          throw new Error('Choose 5–2000 KB.');
        const pick = await Picker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: batch,
          selectionLimit: batch ? 8 : 1,
          quality: 1,
        });
        if (pick.canceled) return;
        if (batch) {
          const outputs = [];
          const assets = pick.assets.slice(0, 8);
          for (const [i, asset] of assets.entries()) {
            if (stop.current) break;
            setMessage('Preparing ' + (i + 1) + ' of ' + assets.length);
            try {
              const jpg = await prepare(asset, 2400);
              remember(jpg.uri);
              const out = await compressImageToTarget({
                sourceUri: jpg.uri,
                dimensions: jpg,
                targetKB: limit,
                enforceMaxKBOnly: true,
                shouldCancel: () => stop.current,
              });
              remember(out.uri);
              if (out.achieved && !stop.current) {
                outputs.push(await save(out.uri, 'jpg'));
              }
            } finally {
              cleanup();
            }
          }
          setMessage(
            (stop.current ? 'Stopped. ' : '') +
              outputs.length +
              ' of ' +
              assets.length +
              ' saved.' + (outputs.length < assets.length && !stop.current ? ' Files over the limit were skipped.' : ''),
          );
        } else {
          const jpg = await prepare(pick.assets[0]);
          remember(jpg.uri);
          if (key === 'ocr') {
            const text = await native.recognize(jpg.uri);
            setOcr(text);
            if (!text) setMessage('No text found. Try a clearer photo.');
          }
          if (key === 'portrait') await save(remember(await native.portrait(jpg.uri)), 'png');
          if (key === 'mask') setMask(jpg);
        }
      }
    } catch (e) {
      if (!stop.current) Alert.alert('Could not finish', e.message || 'Try another file.');
    } finally {
      if (key !== 'mask' || stop.current) cleanup();
      lock.current = false;
      setBusy(false);
    }
  }
  const input =
    key === 'batch'
      ? 'Maximum KB per photo'
      : key === 'watermark'
        ? 'Watermark text'
        : key === 'protect'
          ? 'New password'
          : null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Header showBack title={t('tools')} subtitle={t('local')} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 14 }}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tools.map(([id, icon, title]) => (
            <TouchableOpacity
              key={id}
              disabled={busy}
              onPress={() => select(id)}
              accessibilityRole="button"
              accessibilityState={{ selected: key === id }}
              style={{
                width: '48%',
                padding: 12,
                gap: 8,
                borderRadius: 16,
                backgroundColor: id === key ? '#5031BF' : theme.surface,
              }}
            >
              <Ionicons name={icon} size={21} color={id === key ? 'white' : theme.primary} />
              <Text style={{ fontWeight: '700', color: id === key ? 'white' : theme.text }}>
                {title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={{ color: theme.textSecondary, fontSize: 15, lineHeight: 22 }}>{tool[3]}</Text>
        {tool[4] && !native ? (
          <Text style={{ color: theme.text }}>
            Requires the updated Android build. Unavailable in Expo Go.
          </Text>
        ) : (
          <>
            {input && (
              <TextInput
                key={key}
                editable={!busy}
                placeholder={input}
                accessibilityLabel={input}
                placeholderTextColor={theme.textMuted}
                secureTextEntry={key === 'protect'}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType={key === 'batch' ? 'number-pad' : 'default'}
                maxLength={key === 'watermark' ? 60 : 64}
                value={value}
                onChangeText={setValue}
                style={{
                  padding: 15,
                  borderRadius: 14,
                  backgroundColor: theme.surface,
                  color: theme.text,
                }}
              />
            )}
            {key === 'sign' && (
              <Button
                variant="secondary"
                title={left ? 'Bottom left · switch side' : 'Bottom right · switch side'}
                onPress={() => setLeft(!left)}
              />
            )}
            {mask && <MaskPicker asset={mask} box={box} setBox={setBox} />}
            <Button
              loading={busy}
              title={
                mask
                  ? 'Apply black box'
                  : key === 'scan'
                    ? 'Start scan'
                    : key === 'sign'
                      ? 'Choose PDF, then signature'
                      : t('select')
              }
              onPress={run}
            />
            {mask && !box && !busy && mask.redacted && (
              <Button
                title="Save masked copy"
                onPress={async () => {
                  if (lock.current) return;
                  lock.current = true;
                  setBusy(true);
                  try {
                    await save(mask.uri, 'png');
                    setMask(null);
                    cleanup();
                  } catch (e) {
                    Alert.alert('Save failed', e.message);
                  } finally {
                    lock.current = false;
                    setBusy(false);
                  }
                }}
              />
            )}
            {busy && key === 'batch' && (
              <Button
                title={t('cancel')}
                variant="secondary"
                onPress={() => {
                  stop.current = true;
                }}
              />
            )}
            {!!message && <Text style={{ color: theme.text, fontWeight: '600' }}>{message}</Text>}
            {!!ocr && (
              <Text
                selectable
                style={{
                  padding: 16,
                  color: theme.text,
                  backgroundColor: theme.surface,
                  lineHeight: 23,
                }}
              >
                {ocr}
              </Text>
            )}
            {result && !busy && (
              <>
                <DownloadAction items={outputs} />
                {result.format === 'png' && (
                  <Image
                    style={{ height: 220 }}
                    resizeMode="contain"
                    source={{ uri: result.uri }}
                  />
                )}
                <Button
                  variant="secondary"
                  title={t('files')}
                  onPress={() => router.push('/(tabs)/files')}
                />
                {key !== 'batch' && (
                  <Button
                    title={t('share')}
                    onPress={() =>
                      shareFile(
                        result.uri,
                        result.format === 'pdf' ? 'application/pdf' : 'image/png',
                      ).catch(() => Alert.alert('Cannot share'))
                    }
                  />
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
