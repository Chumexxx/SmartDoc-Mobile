import { useState } from 'react';
import { Alert, Image, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useMe } from '../auth/AuthContext';
import { clinicalService } from '../services/care.service';
import { useAddSlots, useAppointments, useBookAppointment, useChangeAppointment, useDoctors, useEncounters, usePrescriptions, useSlots, useStartConsultation } from '../hooks/care';
import { useMarkAllRead, useNotifications } from '../hooks/account';
import { Chips, EncounterRow, SectionTitle, errAlert } from '../components/common';
import { Button, Card, Empty, Field, H1, Loader, Pill, Screen, T, colors, fmtDateTime, timeAgo } from '../ui';
import { CheckInBanner } from './care';

export function PatientHome() {
  const me = useMe();
  const { t } = useTranslation();
  const list = useEncounters({ page: 1, pageSize: 5 }, 'recent');
  const start = useStartConsultation({ onSuccess: (e) => router.push(`/consultation/${e.id}`), onError: errAlert });
  return (
    <Screen>
      <T weight="bold" size={22}>{t('patient.greeting', { name: me.firstName })}</T>
      <T color={colors.muted} style={{ marginBottom: 16 }}>{t('patient.howAreYou')}</T>
      <CheckInBanner />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 24 }}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={20}>{t('patient.healthCheck')}</T>
          <T size={14} color={colors.muted} style={{ marginBottom: 12 }}>{t('patient.healthCheckDesc')}</T>
          <Button title={`${t('patient.startNow')} ✦`} loading={start.isPending} onPress={() => start.mutate({ channel: 'MOBILE', language: me.preferredLanguage })} style={{ alignSelf: 'flex-start' }} />
        </View>
        <Image source={require('../../assets/humanhealth.png')} style={{ width: 90, height: 90 }} resizeMode="contain" />
      </Card>
      <T weight="bold" size={18} style={{ marginBottom: 6 }}>{t('patient.latest')}</T>
      {list.isLoading ? <Loader /> : !list.data?.length ? <Empty text={t('patient.noActivity')} /> : list.data.map((e) => <EncounterRow key={e.id} e={e} />)}
      <Card style={{ marginTop: 24 }} onPress={() => router.push('/medicines')}>
        <T weight="bold">Medicines</T>
        <T size={13} color={colors.muted}>Your dose reminders, and the doses you've taken.</T>
      </Card>
      <Card style={{ marginTop: 12 }} onPress={() => router.push('/support')}>
        <T weight="bold">Help & support</T>
        <T size={13} color={colors.muted}>Questions about payments, your account or privacy? Find answers or message us.</T>
      </Card>
      <T size={12} color={colors.muted} style={{ marginTop: 24, textAlign: 'center' }}>{t('common.emergencyLine')}</T>
    </Screen>
  );
}

export function Consultations() {
  const me = useMe();
  const { t } = useTranslation();
  const [open, setOpen] = useState<'open' | 'closed'>('open');
  const q = useEncounters({ page: 1, pageSize: 50, active: open === 'open' }, open);
  return (
    <Screen>
      <H1>{me.role === 'DOCTOR' ? 'My cases' : t('nav.consultations')}</H1>
      <Chips value={open} onChange={setOpen} items={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} />
      {q.isLoading ? <Loader /> : !q.data?.length ? <Empty text={t('patient.noActivity')} /> : q.data.map((e) => <EncounterRow key={e.id} e={e} asDoctor={me.role === 'DOCTOR'} />)}
    </Screen>
  );
}

export function Prescriptions() {
  const { t } = useTranslation();
  const q = usePrescriptions();
  return (
    <Screen>
      <H1>{t('nav.prescriptions')}</H1>
      {q.isLoading ? <Loader /> : !q.data?.length ? <Empty text={t('prescriptions.none')} /> : q.data.map((p) => (
        <Card key={p.id} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T weight="bold">Dr {p.doctor.firstName} {p.doctor.lastName}</T>{p.revokedAt && <Pill label={t('prescriptions.revoked')} tone="red" />}</View>
          <T size={12} color={colors.muted} style={{ marginBottom: 6 }}>{fmtDateTime(p.issuedAt)}</T>
          {p.items.map((i) => <T key={i.id} size={14}>• <T weight="bold" size={14}>{i.drugName}{i.strength ? ` ${i.strength}` : ''}</T> — {i.dose}, {i.frequency}{i.durationDays ? `, ${i.durationDays} days` : ''}</T>)}
          <Button title={t('prescriptions.download')} variant="secondary" style={{ marginTop: 10 }} onPress={() => void clinicalService.openPrescriptionPdf(p.id).catch(errAlert)} />
        </Card>
      ))}
    </Screen>
  );
}

export function Appointments() {
  const me = useMe();
  const { t } = useTranslation();
  const [doctorId, setDoctorId] = useState('');
  const isDoctor = me.role === 'DOCTOR';
  const appts = useAppointments();
  const doctors = useDoctors();
  const slots = useSlots(isDoctor ? me.id : doctorId);
  const book = useBookAppointment({ onSuccess: () => Alert.alert('', 'Appointment booked'), onError: errAlert });
  const change = useChangeAppointment({ onError: errAlert });
  const add = useAddSlots(me.id, { onSuccess: () => Alert.alert('', 'Slots added'), onError: errAlert });
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const addSlots = () => {
    const first = new Date(`${date}T${time}:00`);
    add.mutate(Array.from({ length: 4 }, (_, i) => ({ startsAt: new Date(first.getTime() + i * 30 * 60_000).toISOString(), endsAt: new Date(first.getTime() + (i + 1) * 30 * 60_000).toISOString() })));
  };
  return (
    <Screen>
      <H1>{isDoctor ? 'Schedule' : t('nav.appointments')}</H1>
      {!appts.data?.length ? <Empty text={t('appointments.none')} /> : appts.data.map((a) => (
        <Card key={a.id} style={{ marginVertical: 4 }}>
          <T weight="bold">{isDoctor ? `${a.patient.firstName} ${a.patient.lastName}` : `Dr ${a.doctor.firstName} ${a.doctor.lastName}`}</T>
          <T size={13} color={colors.muted}>{fmtDateTime(a.startsAt)}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {isDoctor && <Button title="Done" variant="secondary" onPress={() => change.mutate({ id: a.id, status: 'COMPLETED' })} />}
            <Button title={t('appointments.cancel')} variant="ghost" onPress={() => change.mutate({ id: a.id, status: 'CANCELLED' })} />
          </View>
        </Card>
      ))}
      <SectionTitle>{isDoctor ? 'Add 4 × 30-minute slots' : t('appointments.book')}</SectionTitle>
      {!isDoctor ? (
        <>
          {doctors.data?.map((d) => <Pressable accessibilityRole="button" key={d.id} onPress={() => setDoctorId(d.id)} style={{ padding: 10, borderRadius: 8, marginBottom: 6, backgroundColor: doctorId === d.id ? colors.ink : colors.surface }}><T color={doctorId === d.id ? colors.white : colors.ink}>Dr {d.firstName} {d.lastName}{d.specialty ? ` · ${d.specialty}` : ''}</T></Pressable>)}
          {!!doctorId && (slots.isLoading ? <Loader /> : !slots.data?.filter((s) => !s.booked).length ? <T color={colors.muted}>No open times in the next 30 days.</T> : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{slots.data.filter((s) => !s.booked).map((s) => <Button key={s.id} title={fmtDateTime(s.startsAt)} variant="secondary" loading={book.isPending && book.variables?.slotId === s.id} onPress={() => book.mutate({ slotId: s.id })} />)}</View>
          ))}
        </>
      ) : (
        <>
          <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-12-01" />
          <Field label="First slot (HH:MM)" value={time} onChangeText={setTime} />
          <Button title="Add slots" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(date)} loading={add.isPending} onPress={addSlots} />
          {slots.data?.map((s) => <T key={s.id} size={13} style={{ marginTop: 6 }}>{fmtDateTime(s.startsAt)}{s.booked ? ' · booked' : ''}</T>)}
        </>
      )}
    </Screen>
  );
}

export function Notifications() {
  const q = useNotifications();
  const readAll = useMarkAllRead();
  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <H1>Notifications</H1>
        <Pressable accessibilityRole="button" onPress={() => readAll.mutate()}><T size={13} style={{ textDecorationLine: 'underline' }}>Mark all read</T></Pressable>
      </View>
      {q.isLoading ? <Loader /> : !q.data?.items.length ? <Empty text="Nothing yet." /> : q.data.items.map((n) => {
        const d = (n.data ?? {}) as { encounterId?: string; ticketId?: string };
        const open = d.encounterId ? () => router.push(`/consultation/${d.encounterId}`) : d.ticketId ? () => router.push(`/support/${d.ticketId}`) : undefined;
        return <Pressable accessibilityRole="button" key={n.id} onPress={open} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}><T weight={n.readAt ? 'regular' : 'bold'}>{n.title}</T><T size={13} color={colors.muted}>{n.body} · {timeAgo(n.createdAt)}</T></Pressable>;
      })}
    </Screen>
  );
}
