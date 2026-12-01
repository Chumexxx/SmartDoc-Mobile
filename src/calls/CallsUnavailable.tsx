import { useEffect } from 'react';
import { Alert } from 'react-native';
import { useRealtime } from '../realtime';
import { callEvents } from './events';

const MESSAGE =
  'Voice and video calls need the installed SmartDoc app (a development or store build). They are not available in Expo Go or the web preview. You can keep chatting and sending voice notes here.';

/**
 * Stand-in when this build has no WebRTC (Expo Go, web preview): the rest of the app keeps working, and starting or
 * receiving a call explains why it can't connect here instead of crashing.
 */
export function CallsUnavailable() {
  const { socket } = useRealtime();
  useEffect(() => callEvents.subscribe(() => Alert.alert('Calls', MESSAGE)), []);
  useEffect(() => {
    if (!socket) return;
    const onIncoming = (c: { from?: { name?: string } }) => Alert.alert(`${c.from?.name ?? 'Your doctor'} is calling`, MESSAGE);
    socket.on('call:incoming', onIncoming);
    return () => {
      socket.off('call:incoming', onIncoming);
    };
  }, [socket]);
  return null;
}
