import { useEffect } from 'react';
import { Alert } from 'react-native';
import { callEvents } from './events';

/** Web preview stand-in: native calling (WebRTC) needs a development build on a phone. */
export function CallLayer() {
  useEffect(() => callEvents.subscribe(() => Alert.alert('Calls', 'Voice and video calls run in the installed SmartDoc app.')), []);
  return null;
}
