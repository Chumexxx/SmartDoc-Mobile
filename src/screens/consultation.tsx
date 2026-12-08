import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { VideoView, useVideoPlayer } from 'expo-video';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import type { Message, TriageLevel } from '../types/api';
import { filesService } from '../services/files.service';
import { encountersService, paymentsService } from '../services/care.service';
import { keys } from '../hooks/keys';
import { useAcceptCase, useCloseConsultation, useEncounter, useEncounterPrescriptions, useIssuePrescription, useMessages, useEncounterFollowUps, useScheduleFollowUp, useOverrideTriage, usePayForConsultation, useRequestDoctor, useStartCall, useSummary, useVoiceCapabilities } from '../hooks/care';
import * as SecureStore from 'expo-secure-store';
import { NoVoiceError, speak, stopSpeaking, type Lang } from './speech';

const VOICE_REPLIES_KEY = 'smartdoc.voiceReplies';
import { errAlert } from '../components/common';
import { useMe } from '../auth/AuthContext';
import { useRealtime } from '../realtime';
import { outbox } from '../offline/db';
import type { OutboxItem } from '../offline/outbox';
import { Button, Card, ErrorText, Field, Loader, StatusPill, T, TriagePill, colors, fmtDateTime, naira } from '../ui';
import { callEvents } from '../calls/events';

function VoiceNote({ attachmentId }: { attachmentId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const player = useAudioPlayer(url ? { uri: url } : null);
  return (
    <Pressable accessibilityRole="button" onPress={async () => { if (!url) setUrl(await filesService.url(attachmentId)); else { player.seekTo(0); player.play(); } }} style={{ paddingVertical: 4 }}>
      <T weight="medium">{url ? '▶ Play voice note' : '▶ Load voice note'}</T>
    </Pressable>
  );
}
function Photo({ attachmentId }: { attachmentId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { void filesService.url(attachmentId).then(setUrl).catch(() => undefined); }, [attachmentId]);
  return url ? <Image source={{ uri: url }} style={{ width: 200, height: 200, borderRadius: 8 }} /> : <T size={12}>Photo…</T>;
}

/** Videos load only when tapped, to spare data on slow or metered connections. */
function VideoMessage({ attachmentId }: { attachmentId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const player = useVideoPlayer(url ? { uri: url } : null);
  if (!url) return <Pressable accessibilityRole="button" onPress={async () => setUrl(await filesService.url(attachmentId))} style={{ paddingVertical: 4 }}><T weight="medium">▶ Load video</T></Pressable>;
  return <VideoView player={player} style={{ width: 220, height: 280, borderRadius: 8, backgroundColor: '#000' }} nativeControls contentFit="contain" />;
}

function Bubble({ m, mine, onListen, speaking }: { m: Message; mine: boolean; onListen?: (m: Message) => void; speaking?: boolean }) {
  const { t } = useTranslation();
  if (m.senderType === 'SYSTEM') {
    return (
      <View style={{ alignSelf: 'center', alignItems: 'center', backgroundColor: colors.surface, padding: 10, borderRadius: 8, marginVertical: 6, maxWidth: '90%' }}>
        <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>{m.text}</T>
        {/* Saved call recordings */}
        {m.attachment && m.type === 'VOICE_NOTE' && <VoiceNote attachmentId={m.attachment.id} />}
        {m.attachment && m.type === 'VIDEO' && <VideoMessage attachmentId={m.attachment.id} />}
      </View>
    );
  }
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginVertical: 5 }}>
      {!mine && <T size={11} color={colors.muted}>{m.senderType === 'AI' ? t('chat.assistant') : m.senderType === 'DOCTOR' ? 'Doctor' : 'Patient'}</T>}
      <View style={{ maxWidth: '85%', backgroundColor: mine ? colors.ink : colors.surface, padding: 12, borderRadius: 18, borderBottomRightRadius: mine ? 4 : 18, borderBottomLeftRadius: mine ? 18 : 4 }}>
        {m.text ? <T color={mine ? colors.white : colors.ink}>{m.text}</T> : null}
        {m.attachment && m.type === 'VOICE_NOTE' && <VoiceNote attachmentId={m.attachment.id} />}
        {m.attachment && m.type === 'IMAGE' && <Photo attachmentId={m.attachment.id} />}
        {m.attachment && m.type === 'VIDEO' && <VideoMessage attachmentId={m.attachment.id} />}
        {m.transcript ? <T size={12} color={mine ? '#ddd' : colors.muted}>“{m.transcript}”</T> : null}
      </View>
      {!mine && onListen && m.text && (m.senderType === 'AI' || m.senderType === 'DOCTOR') ? (
        <Pressable onPress={() => onListen(m)} hitSlop={8} style={{ paddingVertical: 6, paddingHorizontal: 4 }} accessibilityRole="button">
          <T size={13} weight="medium" color={colors.muted}>{speaking ? `■ ${t('chat.stopListening')}` : `🔊 ${t('chat.listen')}`}</T>
        </Pressable>
      ) : null}
      <T size={10} color={colors.muted}>{new Date(m.createdAt).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</T>
    </View>
  );
}

export function Consultation() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { socket, online } = useRealtime();
  const [text, setText] = useState('');
  const [aiThinking, setAiThinking] = useState(false);
  const [pending, setPending] = useState<OutboxItem[]>([]);
  const [panel, setPanel] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const recStart = useRef(0);
  const list = useRef<FlatList<Message>>(null);
  const isDoctor = me.role === 'DOCTOR';
  const isPatient = me.role === 'PATIENT';
  // Patients who can't read comfortably can have every new reply read aloud (remembered on this phone).
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const spokenUpTo = useRef<string>(new Date().toISOString());
  const voice = useVoiceCapabilities();
  useEffect(() => { void SecureStore.getItemAsync(VOICE_REPLIES_KEY).then((v) => setVoiceReplies(v === '1')); }, []);
  useEffect(() => () => stopSpeaking(), []);

  // Cached on the device by the hooks, so the conversation is readable offline.
  const encounter = useEncounter(id);
  const messages = useMessages(id);
  const refreshPending = () => void outbox.pending(id).then(setPending);
  useEffect(refreshPending, [id, online]);

  useEffect(() => {
    if (!socket) return;
    const join = () => socket.emit('encounter:join', { encounterId: id });
    join();
    socket.on('connect', join);
    const onMsg = (m: Message) => { if (m.encounterId === id) qc.setQueryData<Message[]>(keys.messages(id), (old = []) => (old.some((x) => x.id === m.id) ? old : [...old, m])); };
    socket.on('message:new', onMsg);
    return () => { socket.emit('encounter:leave', { encounterId: id }); socket.off('connect', join); socket.off('message:new', onMsg); };
  }, [socket, id, qc]);

  useEffect(() => { if (messages.data?.length) void encountersService.markRead(id).catch(() => undefined); }, [id, messages.data?.length]);

  function listen(m: Message) {
    if (!m.text) return;
    if (speakingId === m.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(m.id);
    speak(id, m.id, m.text, (encounter.data?.language ?? 'en') as Lang)
      .catch((err: unknown) => Alert.alert('', err instanceof NoVoiceError ? t('chat.noVoice') : err instanceof Error ? err.message : 'Could not play the reply'))
      .finally(() => setSpeakingId((cur) => (cur === m.id ? null : cur)));
  }

  function toggleVoiceReplies() {
    const next = !voiceReplies;
    setVoiceReplies(next);
    spokenUpTo.current = new Date().toISOString();
    void SecureStore.setItemAsync(VOICE_REPLIES_KEY, next ? '1' : '0');
    if (!next) {
      stopSpeaking();
      setSpeakingId(null);
    }
  }

  // Voice replies: read each new reply from the assistant aloud as it arrives (only ones newer than when it was switched on).
  useEffect(() => {
    if (!isPatient || !voiceReplies) return;
    const latest = [...(messages.data ?? [])].reverse().find((m) => m.senderType === 'AI' && m.text);
    if (latest && latest.createdAt > spokenUpTo.current) {
      spokenUpTo.current = latest.createdAt;
      listen(latest);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.data, voiceReplies, isPatient]);

  /** Everything goes through the outbox, so sending online and offline is the same code path. */
  async function queue(item: Omit<OutboxItem, 'createdAt' | 'attempts'>) {
    await outbox.enqueue(item);
    refreshPending();
    if (!online) return;
    if (!isDoctor && (encounter.data?.status === 'AI_INTAKE' || encounter.data?.status === 'AWAITING_DOCTOR')) setAiThinking(true);
    await outbox.flush();
    setAiThinking(false);
    refreshPending();
    void qc.invalidateQueries({ queryKey: keys.messages(id) });
    void qc.invalidateQueries({ queryKey: keys.encounter(id) });
  }

  async function toggleRecording() {
    if (recording) {
      await recorder.stop();
      setRecording(false);
      const dur = Math.round((Date.now() - recStart.current) / 1000);
      if (recorder.uri && dur >= 1) await queue({ key: Crypto.randomUUID(), encounterId: id, kind: 'voice', fileUri: recorder.uri, mimeType: Platform.OS === 'web' ? 'audio/webm' : 'audio/mp4', durationSec: dur });
      return;
    }
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return Alert.alert(t('chat.micDenied'));
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    recStart.current = Date.now();
    setRecording(true);
  }

  async function pickPhoto() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.7, videoMaxDuration: 120 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    const video = a.type === 'video';
    if (a.fileSize && a.fileSize > (video ? 50 : 15) * 1024 * 1024) return Alert.alert('', video ? 'Videos can be up to 50 MB. Try a shorter clip.' : 'Photos can be up to 15 MB.');
    await queue({ key: Crypto.randomUUID(), encounterId: id, kind: video ? 'video' : 'image', fileUri: a.uri, mimeType: a.mimeType ?? (video ? 'video/mp4' : 'image/jpeg'), durationSec: video && a.duration ? Math.round(a.duration / 1000) : undefined });
  }

  const startCall = useStartCall(id, { onSuccess: (c) => callEvents.open(c), onError: errAlert });
  const pay = usePayForConsultation(id, {
    onSuccess: async (p) => {
      if (p.authorizationUrl) await WebBrowser.openBrowserAsync(p.authorizationUrl);
      // Back from the browser: confirm with the server (it verifies with Paystack).
      await paymentsService.check(p.reference).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: keys.encounter(id) });
    },
    onError: errAlert,
  });
  const requestDoctor = useRequestDoctor(id, { onError: errAlert });
  const accept = useAcceptCase({ onError: errAlert });
  const close = useCloseConsultation(id, { onError: errAlert });

  if (encounter.isLoading || messages.isLoading) return <Loader />;
  const e = encounter.data;
  if (!e) return <SafeAreaView style={{ flex: 1, padding: 20 }}><ErrorText error={encounter.error ?? new Error('Not available offline')} /></SafeAreaView>;
  const participant = e.patient.id === me.id || e.doctor?.id === me.id;
  const title = me.role === 'PATIENT' ? (e.doctor ? `Dr ${e.doctor.firstName} ${e.doctor.lastName}` : e.title) : `${e.patient.firstName} ${e.patient.lastName}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.white }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderBottomWidth: 1, borderColor: colors.line }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('common.back')}><T size={22}>←</T></Pressable>
          <View style={{ flex: 1 }}><T weight="bold" numberOfLines={1}>{title}</T><View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}><StatusPill status={e.status} /><TriagePill level={e.triageLevel} /></View></View>
          {e.status === 'WITH_DOCTOR' && participant && (<><Pressable onPress={() => startCall.mutate('AUDIO')} style={{ padding: 6 }} accessibilityRole="button" accessibilityLabel={t('chat.voiceCall')}><T size={20}>📞</T></Pressable><Pressable onPress={() => startCall.mutate('VIDEO')} style={{ padding: 6 }} accessibilityRole="button" accessibilityLabel={t('chat.videoCall')}><T size={20}>🎥</T></Pressable></>)}
          {me.role !== 'PATIENT' && <Pressable accessibilityRole="button" onPress={() => setPanel(true)} style={{ padding: 6 }}><T weight="medium" size={13}>Case</T></Pressable>}
          {isPatient && e.status !== 'CLOSED' && (
            <Pressable
              onPress={toggleVoiceReplies}
              accessibilityRole="switch"
              accessibilityState={{ checked: voiceReplies }}
              accessibilityLabel={t('chat.voiceReplies')}
              style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, backgroundColor: voiceReplies ? colors.ink : colors.surface }}
            >
              <T size={16} color={voiceReplies ? colors.white : colors.ink}>{voiceReplies ? '🔊' : '🔈'}</T>
            </Pressable>
          )}
        </View>

        {e.triageLevel === 'RED' && e.status !== 'CLOSED' && me.role === 'PATIENT' && (
          <View style={{ backgroundColor: colors.red, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}><T weight="bold" color={colors.white}>{t('chat.emergencyTitle')}</T><T size={13} color={colors.white}>{t('chat.emergencyBody')}</T></View>
            <Pressable accessibilityRole="button" onPress={() => void Linking.openURL('tel:112')} style={{ backgroundColor: colors.white, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 }}><T weight="bold" color={colors.red}>{t('chat.call112')}</T></Pressable>
          </View>
        )}
        {!online && <View style={{ backgroundColor: '#fffaeb', padding: 8 }}><T size={13} color="#93370d">{t('chat.offline')}</T></View>}

        <FlatList
          ref={list}
          data={messages.data ?? []}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <Bubble m={item} mine={item.senderId === me.id} onListen={isPatient ? listen : undefined} speaking={speakingId === item.id} />}
          extraData={speakingId}
          contentContainerStyle={{ padding: 14 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          ListFooterComponent={
            <>
              {pending.map((p) => <View key={p.key} style={{ alignItems: 'flex-end', opacity: 0.6, marginVertical: 5 }}><View style={{ backgroundColor: colors.ink, padding: 12, borderRadius: 18 }}><T color={colors.white}>{p.text ?? (p.kind === 'voice' ? t('chat.voiceNote') : p.kind === 'video' ? t('chat.video') : t('chat.photo'))}</T></View><T size={10} color={colors.muted}>{online ? 'Sending…' : 'Waiting for network'}</T></View>)}
              {aiThinking && <T size={13} color={colors.muted}>{t('chat.aiTyping')}</T>}
            </>
          }
        />

        {isPatient && e.status === 'AI_INTAKE' && voice.data && <T size={12} color={colors.muted} style={{ textAlign: 'center', paddingHorizontal: 16, marginBottom: 6 }}>{voice.data.transcription ? t('chat.talkHint') : t('chat.talkHintNoStt')}</T>}
        {me.role === 'PATIENT' && e.status === 'AI_INTAKE' && <Button title={t('chat.askDoctor')} variant="secondary" style={{ alignSelf: 'center', minHeight: 36, marginBottom: 6 }} onPress={() => requestDoctor.mutate()} />}
        {me.role === 'PATIENT' && e.status === 'AWAITING_DOCTOR' && <T size={12} color={colors.muted} style={{ textAlign: 'center', marginBottom: 6 }}>{t('chat.waitingDoctor')}</T>}
        {me.role === 'PATIENT' && e.status === 'AWAITING_PAYMENT' && (
          <View style={{ backgroundColor: colors.surface, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T size={14} style={{ flex: 1 }}>{t('chat.payToStart', { amount: naira(e.feeKobo ?? 0).slice(1) })}</T>
            <Button title={t('chat.pay')} loading={pay.isPending} onPress={() => pay.mutate()} />
          </View>
        )}
        {isDoctor && !e.doctor && e.status === 'AWAITING_DOCTOR' && <View style={{ padding: 12 }}><Button title="Accept case" loading={accept.isPending} onPress={() => accept.mutate(id)} /></View>}
        {e.status === 'CLOSED' && <T size={13} color={colors.muted} style={{ textAlign: 'center', padding: 12 }}>{t('chat.closed')}</T>}

        {participant && e.canMessage && (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderColor: colors.line }}>
            <Pressable onPress={() => void pickPhoto()} style={{ padding: 10 }} accessibilityRole="button" accessibilityLabel={t('chat.attachPhoto')}><T size={20}>📎</T></Pressable>
            {recording ? <View style={{ flex: 1, padding: 12, backgroundColor: colors.redBg, borderRadius: 22 }}><T color={colors.red}>{t('chat.recording')}</T></View> : (
              <TextInput value={text} onChangeText={setText} placeholder={isDoctor ? 'Write a message to the patient…' : t('chat.placeholder')} placeholderTextColor={colors.muted} accessibilityLabel={isDoctor ? 'Message to the patient' : t('chat.placeholder')} multiline style={{ flex: 1, maxHeight: 120, backgroundColor: colors.surface, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, fontSize: 16, borderWidth: 1, borderColor: colors.line }} />
            )}
            {text.trim() && !recording ? (
              <Pressable onPress={() => { const v = text.trim(); setText(''); void queue({ key: Crypto.randomUUID(), encounterId: id, kind: 'text', text: v }); }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={t('common.send')}><T color={colors.white}>➤</T></Pressable>
            ) : (
              <Pressable onPress={() => void toggleRecording()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: recording ? colors.red : colors.ink, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={recording ? t('chat.stopRecording') : t('chat.record')}><T color={colors.white}>{recording ? '■' : '🎤'}</T></Pressable>
            )}
          </View>
        )}
        {participant && e.status !== 'CLOSED' && <Pressable accessibilityRole="button" onPress={() => Alert.alert(t('chat.confirmEnd'), '', [{ text: t('common.cancel') }, { text: t('chat.endConsultation'), style: 'destructive', onPress: () => close.mutate() }])}><T size={12} color={colors.muted} style={{ textAlign: 'center', paddingBottom: 6, textDecorationLine: 'underline' }}>{t('chat.endConsultation')}</T></Pressable>}
      </KeyboardAvoidingView>
      {me.role !== 'PATIENT' && <CasePanel open={panel} onClose={() => setPanel(false)} encounterId={id} status={e.status} patientId={e.patient.id} />}
    </SafeAreaView>
  );
}

/** Doctor's case sheet: AI handover note, triage override, prescriptions. */
function CasePanel({ open, onClose, encounterId, status, patientId }: { open: boolean; onClose: () => void; encounterId: string; status: string; patientId: string }) {
  const summary = useSummary(encounterId);
  const rx = useEncounterPrescriptions(encounterId);
  const [level, setLevel] = useState<TriageLevel>('YELLOW');
  const [why, setWhy] = useState('');
  const [item, setItem] = useState({ drugName: '', dose: '', frequency: '', durationDays: '', timesPerDay: 0 });
  const followUps = useEncounterFollowUps(encounterId);
  const [afterDays, setAfterDays] = useState(3);
  const [fuNote, setFuNote] = useState('');
  const schedule = useScheduleFollowUp(encounterId, { onSuccess: () => setFuNote(''), onError: errAlert });
  const triage = useOverrideTriage(encounterId, { onSuccess: () => setWhy(''), onError: errAlert });
  const issue = useIssuePrescription(encounterId, { onSuccess: () => setItem({ drugName: '', dose: '', frequency: '', durationDays: '', timesPerDay: 0 }), onError: errAlert });
  const s = summary.data?.content;
  const list = (x: string[] | undefined) => (x?.length ? x.join('; ') : '—');
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <SafeAreaView style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 16 }}><T weight="bold" size={18}>Case</T><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose}><T size={22}>×</T></Pressable></View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
          <Card>
            <T weight="bold" style={{ marginBottom: 6 }}>Handover note</T>
            {summary.isLoading ? <Loader /> : !s ? <T color={colors.muted}>No summary yet.</T> : (
              <>
                <T size={13} color={colors.muted}>Presenting complaint</T><T>{s.presenting_complaint}</T>
                <T size={13} color={colors.muted}>History</T><T>{s.history_of_presenting_complaint}</T>
                <T size={13} color={colors.muted}>Taken so far</T><T>{list(s.medications_and_remedies_taken)}</T>
                <T size={13} color={colors.muted}>Allergies</T><T>{list(s.allergies)}</T>
                {!!s.red_flags.length && <><T size={13} color={colors.red}>Red flags</T><T color={colors.red}>{list(s.red_flags)}</T></>}
                <T size={11} color={colors.muted}>AI-generated — verify with the patient.</T>
              </>
            )}
          </Card>
          {status === 'WITH_DOCTOR' && (
            <Card>
              <T weight="bold" style={{ marginBottom: 6 }}>Change triage</T>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>{(['RED', 'ORANGE', 'YELLOW', 'GREEN'] as const).map((l) => <Pressable accessibilityRole="button" key={l} accessibilityState={{ selected: level === l }} onPress={() => setLevel(l)} style={{ padding: 8, borderRadius: 6, backgroundColor: level === l ? colors.ink : colors.white }}><T size={12} color={level === l ? colors.white : colors.ink}>{l}</T></Pressable>)}</View>
              <Field label="Reason" value={why} onChangeText={setWhy} />
              <Button title="Save triage" disabled={why.trim().length < 3} loading={triage.isPending} onPress={() => triage.mutate({ level, rationale: why })} />
            </Card>
          )}
          <Card>
            <T weight="bold" style={{ marginBottom: 6 }}>Prescriptions</T>
            {rx.data?.map((p) => <T key={p.id} size={14}>• {p.items.map((i) => `${i.drugName} ${i.dose}, ${i.frequency}`).join('; ')} ({fmtDateTime(p.issuedAt)})</T>)}
            {status === 'WITH_DOCTOR' && (
              <View style={{ marginTop: 10 }}>
                <Field label="Drug" value={item.drugName} onChangeText={(v) => setItem({ ...item, drugName: v })} />
                <Field label="Dose" value={item.dose} onChangeText={(v) => setItem({ ...item, dose: v })} placeholder="1 tablet" />
                <Field label="Frequency" value={item.frequency} onChangeText={(v) => setItem({ ...item, frequency: v })} placeholder="twice daily" />
                <Field label="Days" value={item.durationDays} onChangeText={(v) => setItem({ ...item, durationDays: v.replace(/\D/g, '') })} keyboardType="number-pad" />
                <T size={13} weight="medium" style={{ marginBottom: 6 }}>Dose reminders</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                  {[0, 1, 2, 3, 4].map((n) => (
                    <Pressable accessibilityRole="button" key={n} accessibilityState={{ selected: item.timesPerDay === n }} onPress={() => setItem({ ...item, timesPerDay: n })} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: item.timesPerDay === n ? colors.ink : colors.surface }}>
                      <T size={13} color={item.timesPerDay === n ? colors.white : colors.ink}>{n === 0 ? 'None' : `${n}× a day`}</T>
                    </Pressable>
                  ))}
                </View>
                <Button title="Issue prescription" disabled={!item.drugName || !item.dose || !item.frequency} loading={issue.isPending} onPress={() => issue.mutate({ items: [{ drugName: item.drugName, dose: item.dose, frequency: item.frequency, durationDays: item.durationDays ? Number(item.durationDays) : undefined, timesPerDay: item.timesPerDay && item.durationDays ? item.timesPerDay : undefined }] })} />
              </View>
            )}
          </Card>
          {(status === 'WITH_DOCTOR' || status === 'CLOSED') && (
            <Card>
              <T weight="bold" style={{ marginBottom: 6 }}>Follow-up check-in</T>
              {followUps.data?.map((f) => <T key={f.id} size={13}>• {f.status.toLowerCase()} · {fmtDateTime(f.dueAt)}{f.note ? ` · ${f.note}` : ''}</T>)}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 }}>
                {[1, 3, 7, 14, 30].map((d) => (
                  <Pressable accessibilityRole="button" key={d} accessibilityState={{ selected: afterDays === d }} onPress={() => setAfterDays(d)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: afterDays === d ? colors.ink : colors.surface }}>
                    <T size={13} color={afterDays === d ? colors.white : colors.ink}>In {d} day{d > 1 ? 's' : ''}</T>
                  </Pressable>
                ))}
              </View>
              <Field label="Note for the patient (optional)" value={fuNote} onChangeText={setFuNote} />
              <Button title="Schedule check-in" variant="secondary" loading={schedule.isPending} onPress={() => schedule.mutate({ afterDays, note: fuNote || undefined })} />
            </Card>
          )}
          <Button title="Open full patient record" variant="secondary" onPress={() => { onClose(); router.push(`/patient/${patientId}`); }} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
