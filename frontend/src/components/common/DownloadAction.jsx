import React, { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStorage } from '../../context/StorageContext';
import { useTheme } from '../../context/ThemeContext';
import { batchLabel, openDownloads, saveMissingCopies, supportsDownloads } from '../../services/downloads';
import { Button } from './Button';

export default function DownloadAction({ items }) {
  const { downloadFile, recentFiles } = useStorage();
  const { theme } = useTheme();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  if (!items.length || items.some(item => !item?.uri)) return null;
  const current = items.map(item => recentFiles.find(file => file.uri === item.uri) || item);
  const remaining = current.filter(item => !item.downloadUri);
  const failed = remaining.some(item => item.downloadStatus === 'failed');

  async function save() {
    if (lock.current) return;
    if (!remaining.length) return openDownloads();
    lock.current = true;
    setBusy(true);
    try {
      const missed = await saveMissingCopies(current, downloadFile);
      if (missed) {
        Alert.alert('Could not save to Downloads',
          missed + ' of ' + current.length + ' still in My files only. Check free space and retry.');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={{ marginVertical: 10, gap: 8 }}>
      <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{batchLabel(current)}</Text>
      {supportsDownloads && (
        <Button
          title={!remaining.length ? 'Open Downloads' : failed ? 'Retry download' :
            remaining.length > 1 ? 'Save ' + remaining.length + ' to Downloads' : 'Save to Downloads'}
          icon={<Ionicons name={remaining.length ? 'download-outline' : 'folder-open-outline'} size={18} color="#fff" />}
          loading={busy}
          onPress={save}
        />
      )}
    </View>
  );
}
