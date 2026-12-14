import { publishCopy, supportsDownloads } from '../services/downloads';
import * as FS from 'expo-file-system/legacy';
import { FORMFIT_DIR } from '../utils/fileUtils';
import { trackConversion } from '../services/analyticsService';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatFileSize } from '../utils/unitConverter';
import { deleteLocalFile, listDiskExportedFiles } from '../utils/fileUtils';

const DOWNLOAD_KEY = '@formfit_download_copies';
const STORAGE_KEY = '@formfit_recent_files';
const AUTO_DELETE_KEY = '@formfit_auto_delete_policy';

export const AUTO_DELETE_OPTIONS = [
  { id: 'off', label: 'Off', ms: 0 },
  { id: '1d', label: '1 day', ms: 24 * 60 * 60 * 1000 },
  { id: '7d', label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 },
];

export const getReadableExportTitle = (item) => {
  if (!item) return 'Exported file';

  const formatShortDate = (val) => {
    try {
      const d = new Date(val || Date.now());
      if (isNaN(d.getTime())) return 'Recent';
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch {
      return 'Recent';
    }
  };

  let base = item.displayName || item.presetLabel || '';
  if (!base) {
    const rawName = (item.fileName || '').toLowerCase();
    const tool = (item.tool || '').toLowerCase();
    const fmt = (item.format || '').toLowerCase();

    if (tool === 'passport' || rawName.includes('passport') || rawName.includes('_sheet_')) {
      base = rawName.includes('sheet') ? 'Passport sheet' : 'Passport photo';
    } else if (tool === 'signature' || rawName.includes('signature')) {
      base = 'Signature';
    } else if (tool === 'compressor' || rawName.includes('compressed')) {
      base = fmt === 'pdf' || tool === 'pdf-compress' ? 'Compressed PDF' : 'Compressed photo';
    } else if (tool === 'pdf-compress') {
      base = 'Compressed PDF';
    } else if (tool === 'pdf-to-images' || fmt === 'zip') {
      base = fmt === 'zip' ? 'PDF pages ZIP' : 'PDF page image';
    } else if (tool === 'pdf-to-docx' || fmt === 'docx' || fmt === 'doc') {
      base = 'Word document';
    } else if (tool === 'docx-to-pdf') {
      base = 'Converted PDF';
    } else if (tool === 'pdf' || fmt === 'pdf') {
      base = rawName.includes('merge')
        ? 'Merged PDF'
        : rawName.includes('split')
        ? 'Split PDF'
        : 'PDF document';
    } else if (rawName.includes('us_visa')) {
      base = 'US visa photo';
    } else if (rawName.includes('ssc')) {
      base = 'SSC photo';
    } else if (rawName.includes('square')) {
      base = 'Square photo';
    } else {
      base = 'Passport / ID photo';
    }
  }

  return `${base}, ${formatShortDate(item.createdAt)}`;
};

const deduplicateExports = (list) => {
  const seenUris = new Set();
  const seenNames = new Set();
  const result = [];

  for (const item of list) {
    if (!item || !item.uri) continue;
    const normUri = item.uri.trim();
    const normName = (item.fileName || '').trim().toLowerCase();

    if (seenUris.has(normUri)) continue;
    if (normName && seenNames.has(normName)) continue;

    seenUris.add(normUri);
    if (normName) seenNames.add(normName);
    result.push(item);
  }
  return result;
};

const StorageContext = createContext({
  recentFiles: [],
  isLoading: true,
  autoDeletePolicy: 'off',
  setAutoDeletePolicy: async () => {},
  refreshRecentFiles: async () => {},
  addRecentFile: async () => {},
  removeRecentFile: async () => {},
  clearAllRecentFiles: async () => {},
  storageStats: { totalFiles: 0, totalBytes: 0, totalFormatted: '0 B' },
});

export const StorageProvider = ({ children }) => {
  const [autoDownload, setAutoDownload] = useState(false);
  useEffect(() => {
    if (supportsDownloads) AsyncStorage.getItem(DOWNLOAD_KEY)
      .then(value => setAutoDownload(value !== 'off')).catch(() => setAutoDownload(false));
  }, []);

  async function changeDownloads(enabled) {
    await AsyncStorage.setItem(DOWNLOAD_KEY, enabled ? 'on' : 'off');
    setAutoDownload(enabled);
  }

  async function downloadFile(item) {
    const result = await publishCopy(item);
    const updated = { ...item, ...result };
    if (result.downloadUri) {
      setRecentFiles(prev => {
        const next = prev.map(f => f.uri === item.uri ? updated : f);
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    }
    return updated;
  }

  const [recentFiles, setRecentFiles] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [autoDeletePolicy, setAutoDeletePolicyState] = useState('off');

  const purgeExpired = useCallback(async (items, policyId) => {
    const opt = AUTO_DELETE_OPTIONS.find((o) => o.id === policyId);
    if (!opt || !opt.ms) return items;

    const now = Date.now();
    const kept = [];
    for (const entry of items) {
      const ts = Number(entry.createdAt || now);
      if (now - ts > opt.ms) {
        if (entry.uri?.startsWith(FORMFIT_DIR)) {
          await deleteLocalFile(entry.uri).catch(() => {});
        }
      } else {
        kept.push(entry);
      }
    }
    return kept;
  }, []);

  const loadRecentFiles = useCallback(async () => {
    try {
      setIsLoading(true);

      let policy = 'off';
      try {
        const storedPolicy = await AsyncStorage.getItem(AUTO_DELETE_KEY);
        if (storedPolicy && AUTO_DELETE_OPTIONS.some((o) => o.id === storedPolicy)) {
          policy = storedPolicy;
        }
      } catch {}
      setAutoDeletePolicyState(policy);

      let storedList = [];
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) storedList = parsed;
        } catch {}
      }

      const diskList = await listDiskExportedFiles();
      const fileMap = new Map();

      for (const d of diskList) {
        fileMap.set(d.uri, d);
      }

      for (const s of storedList) {
        if (s.uri && fileMap.has(s.uri)) {
          fileMap.set(s.uri, { ...fileMap.get(s.uri), ...s });
        } else if (s.uri) {
          fileMap.set(s.uri, s);
        }
      }

      const sorted = Array.from(fileMap.values()).sort(
        (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
      );
      const deduped = deduplicateExports(sorted);
      const activeList = await purgeExpired(deduped, policy);

      setRecentFiles(activeList);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(activeList));
    } catch (err) {
      console.warn('Failed to load recent files history:', err);
    } finally {
      setIsLoading(false);
    }
  }, [purgeExpired]);

  useEffect(() => {
    loadRecentFiles();
  }, [loadRecentFiles]);

  const setAutoDeletePolicy = async (nextPolicy) => {
    if (!AUTO_DELETE_OPTIONS.some((o) => o.id === nextPolicy)) return;
    setAutoDeletePolicyState(nextPolicy);
    try {
      await AsyncStorage.setItem(AUTO_DELETE_KEY, nextPolicy);
      const cleaned = await purgeExpired(recentFiles, nextPolicy);
      if (cleaned.length !== recentFiles.length) {
        setRecentFiles(cleaned);
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
      }
    } catch (err) {
      console.warn('Failed to update auto-delete policy:', err?.message);
    }
  };

  const addRecentFile = async (item) => {
    try {
      const newEntry = {
        ...await publishCopy(item, autoDownload),
        id: item.id || `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        fileName: item.fileName || 'document',
        displayName: item.displayName || item.presetLabel || null,
        presetLabel: item.presetLabel || null,
        uri: item.uri,
        tool: item.tool || 'photo',
        sizeBytes: item.sizeBytes || 0,
        sizeFormatted: item.sizeFormatted || formatFileSize(item.sizeBytes || 0),
        format: item.format || 'jpg',
        width: item.width || null,
        height: item.height || null,
        dpi: item.dpi || null,
        createdAt: item.createdAt || Date.now(),
      };

      setRecentFiles((prev) => {
        const merged = deduplicateExports([newEntry, ...prev]).slice(0, 50);
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged)).catch((e) =>
          console.warn('AsyncStorage set error:', e?.message)
        );
        return merged;
      });

      trackConversion(newEntry.tool);
      return newEntry;
    } catch (err) {
      console.error('Failed to save recent file record:', err);
      return null;
    }
  };

  async function renameExport(item, input) {
    const base=input.trim();
    if (!/^[\p{L}\p{M}\p{N} _()-]{1,72}$/u.test(base)) throw new Error('Use a short name with letters, numbers, spaces, dashes or brackets.');
    if (!item.uri.startsWith(FORMFIT_DIR) || item.uri.slice(FORMFIT_DIR.length).includes('/'))
      throw new Error('Only FormFit exports can be renamed.');
    const ext = item.fileName.match(/\.[a-z0-9]+$/i)?.[0];
    if (!ext) throw new Error('Unknown file type.');
    const fileName=base+ext, uri=FORMFIT_DIR+fileName;
    if (uri===item.uri) return;
    if ((await FS.getInfoAsync(uri)).exists) throw new Error('This name is already in use.');
    await FS.moveAsync({from:item.uri,to:uri});
    const updated=recentFiles.map(f=>f.uri===item.uri?{...f,uri,fileName,displayName:base}:f);
    try { await AsyncStorage.setItem(STORAGE_KEY,JSON.stringify(updated)); }
    catch(error) { await FS.moveAsync({from:uri,to:item.uri}); throw error; }
    setRecentFiles(updated);
  }

  const removeRecentFile = async (id) => {
    try {
      const ids = new Set(Array.isArray(id) ? id : [id]);
      for (const file of recentFiles) {
        if (ids.has(file.id) && file.uri?.startsWith(FORMFIT_DIR)) await deleteLocalFile(file.uri);
      }
      const updated = recentFiles.filter(f => !ids.has(f.id));
      setRecentFiles(updated);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (err) {
      console.error('Failed to remove recent file:', err);
    }
  };

  const clearAllRecentFiles = async () => {
    try {
      for (const f of recentFiles) {
        if (f.uri?.startsWith(FORMFIT_DIR)) {
          await deleteLocalFile(f.uri);
        }
      }
      setRecentFiles([]);
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      console.error('Failed to clear files history:', err);
    }
  };

  const totalBytes = recentFiles.reduce((acc, curr) => acc + (curr.sizeBytes || 0), 0);
  const storageStats = {
    totalFiles: recentFiles.length,
    totalBytes,
    totalFormatted: formatFileSize(totalBytes),
  };

  return (
    <StorageContext.Provider
      value={{
        recentFiles,
        autoDownload,
        changeDownloads,
        downloadFile,
        isLoading,
        autoDeletePolicy,
        setAutoDeletePolicy,
        refreshRecentFiles: loadRecentFiles,
        addRecentFile,
        removeRecentFile,
        renameExport,
        clearAllRecentFiles,
        storageStats,
      }}
    >
      {children}
    </StorageContext.Provider>
  );
};

export const useStorage = () => useContext(StorageContext);
