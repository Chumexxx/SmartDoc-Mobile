import { configure } from '@testing-library/react-native';
import { fakeFetch, resetApi, unhandled } from './api';
import { fakeDatabase, fakeSocket, media, secureItems, sqliteTables } from './native';

jest.mock('expo-secure-store', () => {
  const { secureItems: items } = jest.requireActual<typeof import('./native')>('./native');
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
    getItemAsync: async (k: string) => items.get(k) ?? null,
    setItemAsync: async (k: string, v: string) => void items.set(k, v),
    deleteItemAsync: async (k: string) => void items.delete(k),
  };
});
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => jest.requireActual<typeof import('./native')>('./native').fakeDatabase }));
jest.mock('expo-notifications', () => {
  const { media: m } = jest.requireActual<typeof import('./native')>('./native');
  return {
    setNotificationHandler: () => undefined,
    addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
    addNotificationReceivedListener: () => ({ remove: () => undefined }),
    getPermissionsAsync: async () => ({ granted: false, status: 'undetermined' }),
    requestPermissionsAsync: async () => ({ granted: m.notificationsAllowed, status: m.notificationsAllowed ? 'granted' : 'denied' }),
    getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[test]' }),
    setNotificationChannelAsync: async () => null,
    AndroidImportance: { MAX: 5, DEFAULT: 3 },
  };
});
jest.mock('expo-audio', () => {
  const { media: m } = jest.requireActual<typeof import('./native')>('./native');
  const player = (src: { uri?: string } | null) => ({ play: () => src?.uri && m.played.push(src.uri), pause: () => undefined, seekTo: () => undefined, remove: () => undefined, addListener: () => ({ remove: () => undefined }) });
  return {
    RecordingPresets: { HIGH_QUALITY: {} },
    useAudioRecorder: () => m.recorder,
    useAudioPlayer: player,
    createAudioPlayer: player,
    setAudioModeAsync: async () => undefined,
    requestRecordingPermissionsAsync: async () => ({ granted: m.micAllowed, status: m.micAllowed ? 'granted' : 'denied' }),
  };
});
jest.mock('expo-video', () => ({ useVideoPlayer: () => ({ play: () => undefined }), VideoView: () => null }));
jest.mock('expo-speech', () => {
  const { media: m } = jest.requireActual<typeof import('./native')>('./native');
  return {
    speak: (text: string, o?: { onDone?: () => void }) => { m.spoken.push(text); o?.onDone?.(); },
    stop: async () => undefined,
    getAvailableVoicesAsync: async () => [{ identifier: 'en', language: 'en-NG', name: 'English', quality: 'Default' }],
  };
});
jest.mock('expo-image-picker', () => {
  const { media: m } = jest.requireActual<typeof import('./native')>('./native');
  return {
    launchImageLibraryAsync: async () => (m.nextPick ? { canceled: false, assets: [m.nextPick] } : { canceled: true, assets: null }),
    launchCameraAsync: async () => (m.nextPick ? { canceled: false, assets: [m.nextPick] } : { canceled: true, assets: null }),
    requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
    requestCameraPermissionsAsync: async () => ({ granted: true }),
  };
});
jest.mock('expo-crypto', () => {
  const nodeCrypto = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  return { randomUUID: () => nodeCrypto.randomUUID(), getRandomBytes: (n: number) => new Uint8Array(nodeCrypto.randomBytes(n)) };
});
jest.mock('expo-device', () => {
  const { media: m } = jest.requireActual<typeof import('./native')>('./native');
  return { get isDevice() { return m.isDevice; } };
});
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), useFonts: () => [true, null], isLoaded: () => true }));
jest.mock('socket.io-client', () => ({ io: () => jest.requireActual<typeof import('./native')>('./native').fakeSocket }));
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('../../src/monitoring/sentry', () => ({
  initMonitoring: () => undefined,
  setMonitoringUser: () => undefined,
  reportError: jest.fn(),
  wrapRoot: <T>(c: T) => c,
}));
// Calls need WebRTC, which only exists in a development build on a real device.
jest.mock('../../src/calls/CallLayer', () => ({ CallLayer: () => null }));
jest.mock('../../src/calls/setup', () => ({ setupCalls: () => undefined }));

configure({ asyncUtilTimeout: 5000 });

beforeEach(() => {
  resetApi();
  fakeFetch.mockClear();
  global.fetch = fakeFetch as unknown as typeof fetch;
  secureItems.clear();
  sqliteTables.cache.clear();
  sqliteTables.outbox.clear();
  fakeSocket.reset();
  media.reset();
});

afterEach(() => {
  const missed = [...unhandled];
  if (missed.length) throw new Error(`The screen made requests the test didn't answer:\n  ${missed.join('\n  ')}`);
});

export { fakeDatabase };
