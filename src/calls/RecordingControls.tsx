import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import type { CallCredentials } from '../types/api';
import { clinicalService } from '../services/care.service';
import { useRealtime } from '../realtime';
import { useMe } from '../auth/AuthContext';
import { T, colors } from '../ui';

type RecordingState = CallCredentials['recording'];

/**
 * Recording during a call. Nothing is recorded until both people agree: asking counts as your consent, and the other
 * person must accept on their own screen. Either can stop at any time.
 */
export function RecordingControls({ call }: { call: CallCredentials }) {
  const me = useMe();
  const { socket } = useRealtime();
  const [state, setState] = useState<RecordingState>(call.recording);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = (s: RecordingState) => {
      if (s.callId !== call.callId) return;
      setState((prev) => {
        if (prev.status === 'REQUESTED' && s.status === 'DECLINED' && s.requestedById === me.id) Alert.alert('Recording', 'They chose not to record this call.');
        return s;
      });
    };
    socket.on('call:recording', onUpdate);
    return () => {
      socket.off('call:recording', onUpdate);
    };
  }, [socket, call.callId, me.id]);

  if (!state.available) return null;

  const run = async (action: () => Promise<RecordingState>) => {
    setBusy(true);
    try {
      setState(await action());
    } catch (e) {
      Alert.alert('Recording', e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const button = (label: string, onPress: () => void, primary = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPress} style={{ flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? colors.white : 'rgba(255,255,255,0.15)' }}>
      <T weight="medium" color={primary ? colors.ink : colors.white}>{label}</T>
    </Pressable>
  );

  if (state.status === 'REQUESTED' && state.requestedById !== me.id) {
    return (
      <View style={{ backgroundColor: '#1c1c1c', borderRadius: 16, padding: 16, marginHorizontal: 16, gap: 10 }} accessibilityRole="alert">
        <T weight="bold" color={colors.white}>Record this call?</T>
        <T size={13} color="#ccc">
          The other person asked to record. If you agree, the recording is saved encrypted in this consultation, where only the people caring for you can play it. Either of you can stop it at any time.
        </T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {button('Don’t record', () => void run(() => clinicalService.respondToRecording(call.callId, false)))}
          {button('Allow recording', () => void run(() => clinicalService.respondToRecording(call.callId, true)), true)}
        </View>
      </View>
    );
  }

  const note = (text: string) => <T size={13} color="#ccc" style={{ textAlign: 'center', marginHorizontal: 16 }}>{text}</T>;
  if (state.status === 'REQUESTED') return note('Waiting for them to agree to recording…');
  if (state.status === 'PROCESSING') return note('Saving the recording to the consultation…');
  if (state.status === 'SAVED') return note('Recording saved to the consultation.');
  if (state.status === 'RECORDING') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16 }}>
        <T color="#f87171" weight="medium">● Recording</T>
        {button('Stop recording', () => void run(() => clinicalService.stopRecording(call.callId)))}
      </View>
    );
  }
  return <View style={{ flexDirection: 'row', marginHorizontal: 16 }}>{button(state.status === 'FAILED' ? 'Try recording again' : '● Record call', () => void run(() => clinicalService.requestRecording(call.callId)))}</View>;
}
