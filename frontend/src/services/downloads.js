import { requireOptionalNativeModule } from 'expo';
import { Alert, Linking, Platform } from 'react-native';

const native = requireOptionalNativeModule('DocSahayakTools');
export const supportsDownloads = Platform.OS === 'android' && Platform.Version >= 29;
const pending = new Map();

export async function publishCopy(item, enabled = true) {
  if (!supportsDownloads || !enabled || item.shareOnly) return { downloadStatus: 'private' };
  if (pending.has(item.uri)) return pending.get(item.uri);
  const task = (async () => {
    try {
      const name = item.fileName.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '');
      const downloadUri = await native.publishDownload(item.uri, name);
      if (!downloadUri?.startsWith('content://')) throw new Error('No download');
      return { downloadUri, downloadStatus: 'saved' };
    } catch {
      return { downloadStatus: 'failed' };
    }
  })();
  pending.set(item.uri, task);
  try { return await task; } finally { pending.delete(item.uri); }
}

export function locationLabel(item) {
  if (item?.downloadStatus === 'saved') return 'Saved to Downloads/DocSahayak';
  if (item?.downloadStatus === 'failed') return 'Download failed · Saved in DocSahayak';
  return 'Saved in DocSahayak';
}

export function batchLabel(items) {
  const saved = items.filter(i => i?.downloadStatus === 'saved').length;
  if (saved === items.length && saved) return locationLabel(items[0]);
  if (items.some(i => i?.downloadStatus === 'failed') || saved)
    return saved + ' of ' + items.length + ' in Downloads/DocSahayak · All in DocSahayak';
  return 'Saved in DocSahayak';
}

export async function openDownloads() {
  try { await Linking.sendIntent('android.intent.action.VIEW_DOWNLOADS'); }
  catch { Alert.alert('Open My Files', 'Go to Downloads and open the DocSahayak folder.'); }
}

export function showSaved(item, router, downloadFile) {
  if (!item) return Alert.alert('Could not confirm save', 'Check My files before trying again.');
  const buttons = [{ text: 'Done', style: 'cancel' }];
  if (router) buttons.push({ text: 'My files', onPress: () => router.push('/(tabs)/files') });
  if (item.downloadUri) buttons.push({ text: 'Open Downloads', onPress: openDownloads });
  else if (supportsDownloads && downloadFile) {
    buttons.push({
      text: item.downloadStatus === 'failed' ? 'Retry download' : 'Save to Downloads',
      onPress: async () => {
        try {
          showSaved(await downloadFile(item), router);
        } catch {
          Alert.alert('Download failed', 'Retry from My files.');
        }
      },
    });
  }
  const hint = item.downloadStatus === 'failed'
    ? '\nCheck free space and retry from the file menu in DocSahayak.' : '';
  Alert.alert(locationLabel(item), item.fileName + ' · ' + item.sizeFormatted + hint, buttons);
}

// Keep large exports sequential. Successfully published pages are skipped on retry.
export async function saveMissingCopies(items, downloadFile) {
  let missed = 0;
  for (const item of items) {
    if (item.downloadUri) continue;
    try {
      const saved = await downloadFile(item);
      if (!saved?.downloadUri) missed++;
    } catch {
      missed++;
    }
  }
  return missed;
}
