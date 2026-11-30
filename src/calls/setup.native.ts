import { registerGlobals } from '@livekit/react-native';

/** Installs the WebRTC globals LiveKit needs. Must run once before any call. */
export const setupCalls = () => registerGlobals();
