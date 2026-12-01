import { callsAvailable } from './support';

/** Installs the WebRTC globals LiveKit needs, when this build has WebRTC (not in Expo Go). Runs once at start-up. */
export const setupCalls = () => {
  if (!callsAvailable) return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require('@livekit/react-native') as typeof import('@livekit/react-native')).registerGlobals();
};
