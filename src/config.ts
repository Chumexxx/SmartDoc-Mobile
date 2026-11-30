import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * API origin. Override with EXPO_PUBLIC_API_URL (e.g. your LAN IP when testing on a phone, or the
 * production https URL). Defaults: Android emulator → host machine via 10.0.2.2; web/iOS sim → localhost.
 */
const fromConfig = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? fromConfig ?? 'http://10.0.2.2:4000' : 'http://localhost:4000');
