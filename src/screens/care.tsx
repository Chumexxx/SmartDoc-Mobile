import { useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAnswerCheckIn, useCheckIns, useMarkTaken, useMedicines, useSetReminders } from '../hooks/care';
import { errAlert } from '../components/common';
import { Button, Card, Empty, ErrorText, Field, H1, Loader, Screen, Sub, T, colors } from '../ui';

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });
const day = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (new Date(today.getTime() + 86400_000).toDateString() === d.toDateString()) return 'Tomorrow';
  return d.toLocaleDateString('en-NG', { weekday: 'short' });
};

/** Medicines with reminders: tick off doses, see what's next, turn reminders off per prescription. */
export function Medicines() {
  const meds = useMedicines();
  const taken = useMarkTaken({ onError: errAlert });
  const toggle = useSetReminders({ onError: errAlert });
  if (meds.isLoading) return <Loader />;
  return (
    <Screen>
      <H1>Medicines</H1>
      <Sub>A reminder for each dose your doctor prescribed, as a notification and on WhatsApp if you use it.</Sub>
      {meds.error && <ErrorText error={meds.error} />}
      {!meds.data?.length ? (
        <Empty text="No reminders yet. When a doctor prescribes a course with set times, your doses appear here." />
      ) : (
        meds.data.map((rx) => (
          <Card key={rx.prescriptionId} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T size={13} color={colors.muted}>From {rx.doctor}</T>
                {rx.adherence.due > 0 && <T size={13}>{rx.adherence.taken} of {rx.adherence.due} doses taken</T>}
              </View>
              <T size={12} color={colors.muted}>Reminders</T>
              <Switch value={rx.remindersEnabled} onValueChange={(enabled) => toggle.mutate({ prescriptionId: rx.prescriptionId, enabled })} accessibilityLabel="Dose reminders" />
            </View>
            {rx.items.map((item) => (
              <View key={item.id} style={{ marginTop: 12 }}>
                <T weight="medium">{item.name}</T>
                {item.instructions ? <T size={13} color={colors.muted}>{item.instructions}</T> : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {item.doses.map((d) => {
                    const due = new Date(d.dueAt) <= new Date();
                    const label = `${day(d.dueAt)} ${time(d.dueAt)}`;
                    if (d.takenAt) return <View key={d.id} style={{ backgroundColor: '#ecfdf3', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}><T size={12} color={colors.green}>✓ {label}</T></View>;
                    if (due) return <Pressable accessibilityRole="button" key={d.id} onPress={() => taken.mutate(d.id)} style={{ backgroundColor: colors.ink, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}><T size={12} color={colors.white}>{label} · I took it</T></Pressable>;
                    return <View key={d.id} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}><T size={12} color={colors.muted}>{label}</T></View>;
                  })}
                </View>
                <T size={12} color={colors.muted} style={{ marginTop: 4 }}>{item.remaining} dose{item.remaining === 1 ? '' : 's'} left</T>
              </View>
            ))}
          </Card>
        ))
      )}
    </Screen>
  );
}

/** Shown on the patient home screen when a doctor's check-in is waiting. */
export function CheckInBanner() {
  const checkIns = useCheckIns();
  const c = checkIns.data?.[0];
  if (!c) return null;
  return (
    <Card style={{ backgroundColor: '#fff7ed', borderColor: '#fed7aa', marginBottom: 14 }} onPress={() => router.push(`/check-in/${c.id}`)}>
      <T weight="bold">Your doctor asked how you're feeling</T>
      {c.note ? <T size={13} style={{ marginTop: 4 }}>{c.note}</T> : null}
      <T size={13} weight="medium" style={{ marginTop: 8, textDecorationLine: 'underline' }}>Answer</T>
    </Card>
  );
}

const FEELINGS = [
  { value: 'BETTER' as const, label: 'Better' },
  { value: 'SAME' as const, label: 'About the same' },
  { value: 'WORSE' as const, label: 'Worse' },
];

/** Answer a check-in. "Worse" opens a new consultation with the assistant, which also tells the doctor. */
export function CheckIn() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const checkIns = useCheckIns();
  const [feeling, setFeeling] = useState<'BETTER' | 'SAME' | 'WORSE' | null>(null);
  const [note, setNote] = useState('');
  const answer = useAnswerCheckIn({
    onSuccess: (r) => {
      if (r.encounterId) {
        Alert.alert('We opened a consultation', 'The assistant will check how serious this is. Your doctor has been told.');
        router.replace(`/consultation/${r.encounterId}`);
      } else {
        Alert.alert('Thank you', 'Your doctor has been told.');
        router.replace('/home');
      }
    },
    onError: errAlert,
  });
  if (checkIns.isLoading) return <Loader />;
  const c = checkIns.data?.find((x) => x.id === id);
  if (!c) return <Screen><Empty text="This check-in has already been answered." /></Screen>;
  return (
    <Screen>
      <H1>How are you feeling?</H1>
      <Sub>Since your last consultation.</Sub>
      {c.note ? <Card style={{ marginBottom: 12 }}><T size={13} color={colors.muted}>Your doctor’s note</T><T>{c.note}</T></Card> : null}
      {FEELINGS.map((f) => (
        <Pressable accessibilityRole="radio" key={f.value} onPress={() => setFeeling(f.value)} style={{ borderWidth: 2, borderColor: feeling === f.value ? colors.ink : colors.line, borderRadius: 14, padding: 14, marginBottom: 8 }} accessibilityState={{ checked: feeling === f.value }}>
          <T weight="medium">{f.label}</T>
        </Pressable>
      ))}
      <Field label="Anything to add? (optional)" value={note} onChangeText={setNote} multiline />
      {feeling === 'WORSE' && <T size={13} color={colors.red} style={{ marginBottom: 8 }}>If this is an emergency, call 112 or go to the nearest hospital now.</T>}
      <Button title="Send" disabled={!feeling} loading={answer.isPending} onPress={() => feeling && answer.mutate({ id, feeling, note })} />
    </Screen>
  );
}
