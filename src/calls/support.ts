import Constants, { ExecutionEnvironment } from 'expo-constants';
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

/**
 * Whether this build can place calls. LiveKit needs the WebRTC native module, which Expo Go and the web preview
 * don't include: importing LiveKit there throws at start-up and takes the whole app down. So LiveKit is only loaded
 * when the module is really present (a development build or a store build).
 */
function detect(): boolean {
  if (Platform.OS === 'web') return false;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return false; // Expo Go
  try {
    return !!(NativeModules.WebRTCModule ?? TurboModuleRegistry.get('WebRTCModule'));
  } catch {
    return false;
  }
}

export const callsAvailable = detect();
