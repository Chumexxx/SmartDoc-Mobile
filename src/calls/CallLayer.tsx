import type { ComponentType } from 'react';
import { callsAvailable } from './support';
import { CallsUnavailable } from './CallsUnavailable';

/**
 * Incoming-call screen and in-call UI. LiveKit is required lazily, only when the build has WebRTC, so that importing
 * this file never loads the native module in Expo Go (where it doesn't exist and would crash the app).
 */
const Impl: ComponentType = callsAvailable
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('./LiveKitCallLayer') as { CallLayer: ComponentType }).CallLayer
  : CallsUnavailable;

export function CallLayer() {
  return <Impl />;
}
