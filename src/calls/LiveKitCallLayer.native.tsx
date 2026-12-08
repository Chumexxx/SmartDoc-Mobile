import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AudioSession, LiveKitRoom, VideoTrack, isTrackReference, useTracks, useLocalParticipant } from '@livekit/react-native';
import { Track } from 'livekit-client';
import * as Notifications from 'expo-notifications';
import type { CallCredentials } from '../types/api';
import { clinicalService } from '../services/care.service';
import { useRealtime } from '../realtime';
import { T, colors } from '../ui';
import { callEvents } from './events';
import { RecordingControls } from './RecordingControls';

interface Ringing { callId: string; type: 'AUDIO' | 'VIDEO'; from: { name: string } }

function Stage({ video }: { video: boolean }) {
  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const remote = tracks.find((t) => isTrackReference(t) && !t.participant.isLocal);
  const local = tracks.find((t) => isTrackReference(t) && t.participant.isLocal);
  return (
    <View style={{ flex: 1 }}>
      {video && remote && isTrackReference(remote) ? <VideoTrack trackRef={remote} style={StyleSheet.absoluteFill} objectFit="cover" /> : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T color={colors.white} size={18}>{video ? 'Waiting for video…' : 'Voice call'}</T></View>
      )}
      {video && local && isTrackReference(local) && <VideoTrack trackRef={local} style={s.pip} objectFit="cover" mirror />}
      <View style={s.controls}>
        <Pressable accessibilityRole="button" style={s.ctrl} onPress={() => void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}><T color={colors.white}>{isMicrophoneEnabled ? 'Mute' : 'Unmute'}</T></Pressable>
        {video && <Pressable accessibilityRole="button" style={s.ctrl} onPress={() => void localParticipant.setCameraEnabled(!isCameraEnabled)}><T color={colors.white}>{isCameraEnabled ? 'Camera off' : 'Camera on'}</T></Pressable>}
      </View>
    </View>
  );
}

/** Incoming-call sheet + full-screen LiveKit room. Requires a development build (not Expo Go). */
export function CallLayer() {
  const { t } = useTranslation();
  const { socket } = useRealtime();
  const [ringing, setRinging] = useState<Ringing | null>(null);
  const [active, setActive] = useState<CallCredentials | null>(null);

  useEffect(() => callEvents.subscribe(setActive), []);
  useEffect(() => {
    if (!active) return;
    void AudioSession.startAudioSession();
    return () => void AudioSession.stopAudioSession();
  }, [active]);

  useEffect(() => {
    if (!socket) return;
    const onIncoming = (r: Ringing) => setRinging(r);
    const onEnded = (e: { callId: string }) => { setRinging((r) => (r?.callId === e.callId ? null : r)); setActive((a) => (a?.callId === e.callId ? null : a)); };
    socket.on('call:incoming', onIncoming);
    socket.on('call:ended', onEnded);
    return () => { socket.off('call:incoming', onIncoming); socket.off('call:ended', onEnded); };
  }, [socket]);

  // Tapping an incoming-call push notification opens the ringing sheet.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const d = resp.notification.request.content.data as { type?: string; callId?: string; callType?: 'AUDIO' | 'VIDEO' };
      if (d.type === 'call.incoming' && d.callId) setRinging({ callId: d.callId, type: d.callType ?? 'AUDIO', from: { name: 'your care team' } });
    });
    return () => sub.remove();
  }, []);

  const answer = async () => {
    if (!ringing) return;
    try { setActive(await clinicalService.joinCall(ringing.callId)); } catch { /* call ended */ }
    setRinging(null);
  };
  const end = async (callId: string) => {
    await clinicalService.endCall(callId).catch(() => undefined);
    setRinging(null);
    setActive(null);
  };

  return (
    <>
      <Modal visible={!!ringing && !active} transparent animationType="slide">
        <View style={s.sheetWrap}>
          <View style={s.sheet}>
            <T color="#ccc" size={13}>{t('call.incoming', { type: ringing?.type === 'VIDEO' ? t('call.video') : t('call.voice') })}</T>
            <T color={colors.white} weight="bold" size={20} style={{ marginBottom: 16 }}>{t('call.from', { name: ringing?.from.name ?? '' })}</T>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable accessibilityRole="button" style={[s.big, { backgroundColor: colors.red }]} onPress={() => ringing && void end(ringing.callId)}><T color={colors.white} weight="medium">{t('call.decline')}</T></Pressable>
              <Pressable accessibilityRole="button" style={[s.big, { backgroundColor: colors.green }]} onPress={() => void answer()}><T color={colors.white} weight="medium">{t('call.answer')}</T></Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={!!active} animationType="fade" onRequestClose={() => { if (active) void end(active.callId); }}>
        {active && (
          <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
            <LiveKitRoom serverUrl={active.url} token={active.token} connect audio video={active.type === 'VIDEO'} options={{ adaptiveStream: { pixelDensity: 'screen' } }} onDisconnected={() => void end(active.callId)}>
              <Stage video={active.type === 'VIDEO'} />
            </LiveKitRoom>
            <View style={{ paddingTop: 12 }}><RecordingControls call={active} /></View>
            <Pressable accessibilityRole="button" style={[s.big, { backgroundColor: colors.red, margin: 16 }]} onPress={() => void end(active.callId)}><T color={colors.white} weight="medium">{t('call.end')}</T></Pressable>
          </SafeAreaView>
        )}
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  sheetWrap: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  sheet: { backgroundColor: '#000', borderRadius: 20, padding: 20 },
  big: { flex: 1, minHeight: 52, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pip: { position: 'absolute', right: 16, top: 16, width: 110, height: 160, borderRadius: 12, overflow: 'hidden' },
  controls: { position: 'absolute', bottom: 16, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 12 },
  ctrl: { backgroundColor: 'rgba(255,255,255,0.15)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
});
