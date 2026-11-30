import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Refresh tokens live in the iOS Keychain / Android Keystore via SecureStore, readable only while the
 * device is unlocked. On web (development preview only) they are kept in memory, never localStorage.
 */
const memory = new Map<string, string>();
const native = Platform.OS !== 'web';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const secure = {
  get: async (k: string) => (native ? SecureStore.getItemAsync(k, opts) : memory.get(k) ?? null),
  set: async (k: string, v: string) => (native ? SecureStore.setItemAsync(k, v, opts) : void memory.set(k, v)),
  del: async (k: string) => (native ? SecureStore.deleteItemAsync(k, opts) : void memory.delete(k)),
};
