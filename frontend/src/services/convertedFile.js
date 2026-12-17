import * as FileSystem from 'expo-file-system/legacy';
import { ensureDirectoryExists } from '../utils/fileUtils';

// Both endpoints return a UUID. Derive paths locally so response text cannot
// change the origin or select an existing file in the exports directory.
export function jobPath(jobId, download = false) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(jobId)) {
    throw new Error('The converter returned an invalid job reference.');
  }
  return '/api/v1/documents/' + (download ? 'download/' : 'jobs/') + jobId;
}

export async function downloadConverted(origin, jobId, result, extension, onProgress, signal) {
  const url = origin + jobPath(jobId, true);
  if (result.jobId !== jobId || !Number.isSafeInteger(result.outputSizeBytes) || result.outputSizeBytes < 6) {
    throw new Error('Incomplete conversion details. Please try again.');
  }
  const dir = FileSystem.documentDirectory + 'docsahayak_exports/';
  await ensureDirectoryExists(dir);
  const fileName = 'DocSahayak_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9) + '.' + extension;
  const uri = dir + fileName;
  const partial = uri + '.part';
  try {
    if (signal?.aborted) throw new Error("Conversion cancelled.");
    const response = await FileSystem.downloadAsync(url, partial);
    if (response.status !== 200) throw new Error('Download failed. Check your connection and try again.');
    onProgress?.({ stage: 'checking', message: 'Checking file type and size before saving…' });
    const info = await FileSystem.getInfoAsync(partial);
    if (!info.exists || info.size !== result.outputSizeBytes) {
      throw new Error('Incomplete download. Check free space and your connection.');
    }
    // Read only the signature. DOCX is a ZIP container.
    const pdf = extension === 'pdf';
    const head = await FileSystem.readAsStringAsync(partial, {
      encoding: FileSystem.EncodingType.Base64, position: 0, length: pdf ? 5 : 4,
    });
    if (head.trim() !== (pdf ? 'JVBERi0=' : 'UEsDBA==')) {
      throw new Error('Unexpected download format. No file was saved.');
    }
    if (signal?.aborted) throw new Error("Conversion cancelled.");
    await FileSystem.moveAsync({ from: partial, to: uri });
    return { uri, fileName };
  } catch (error) {
    await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => {});
    throw error;
  }
}
