import { Alert, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { API_URL } from './config';
import { getAccessToken } from './api/client';

/**
 * Download an authenticated file (prescription PDF, data export) to the app's cache and open the
 * system share/viewer sheet. The file is deleted from the cache after sharing.
 */
export async function downloadAndShare(path: string, filename: string, mimeType: string) {
  if (Platform.OS === 'web') {
    const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${getAccessToken()}` } });
    const url = URL.createObjectURL(await res.blob());
    window.open(url, '_blank');
    return;
  }
  const target = `${FileSystem.cacheDirectory}${filename}`;
  const r = await FileSystem.downloadAsync(`${API_URL}${path}`, target, { headers: { Authorization: `Bearer ${getAccessToken()}` } });
  if (r.status !== 200) return Alert.alert('Download failed', 'Please try again.');
  await Sharing.shareAsync(r.uri, { mimeType, dialogTitle: filename });
  await FileSystem.deleteAsync(r.uri, { idempotent: true });
}
