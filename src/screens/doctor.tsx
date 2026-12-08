import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth, useMe } from '../auth/AuthContext';
import { useAcceptCase, useEncounters, useMyPatients, usePatientRecord, useQueue, useSetDuty } from '../hooks/care';
import { keys } from '../hooks/keys';
import { EncounterRow, errAlert, useDebounced } from '../components/common';
import { Button, Card, Empty, ErrorText, Field, H1, Loader, Pill, Screen, Sub, T, TriagePill, colors, fmtDateTime, timeAgo } from '../ui';
import { HospitalPatients } from './hospital';

export function DoctorHome() {
  const me = useMe();
  const { reloadUser } = useAuth();
  const qc = useQueryClient();
  const queue = useQueue();
  const mine = useEncounters({ page: 1, pageSize: 20, active: true }, 'open');
  const duty = useSetDuty({ onSuccess: () => void reloadUser(), onError: errAlert });
  const accept = useAcceptCase({ onSuccess: (_r, id) => router.push(`/consultation/${id}`), onError: (e) => { errAlert(e); void qc.invalidateQueries({ queryKey: keys.queue }); } });
  const verified = me.doctor?.verificationStatus === 'VERIFIED';
  const noHospital = !me.memberships.length;
  return (
    <Screen>
      <H1>Hi, Dr {me.lastName}</H1>
      {noHospital ? <Sub>You are not with any hospital right now. A hospital needs to invite you before you can take cases.</Sub> : verified ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <T color={colors.muted}>{me.doctor?.onDuty ? 'On duty — receiving new cases' : 'Off duty'}</T>
          <Switch value={!!me.doctor?.onDuty} onValueChange={(v) => duty.mutate(v)} accessibilityLabel="On duty" />
        </View>
      ) : <Sub>Your MDCN licence is awaiting verification by your hospital.</Sub>}
      <T weight="bold" size={18} style={{ marginBottom: 8 }}>Waiting for a doctor</T>
      {queue.isLoading ? <Loader /> : !queue.data?.length ? <Empty text="No one is waiting right now." /> : queue.data.map((c) => (
        <Card key={c.encounterId} style={{ marginBottom: 8, backgroundColor: c.triageLevel === 'RED' ? colors.redBg : colors.surface }}>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}><TriagePill level={c.triageLevel} />{c.overdue && <Pill label="Overdue" tone="red" />}{c.targetedToMyHospital && <Pill label="Your hospital" />}</View>
          <T weight="bold">{c.patient.firstName}{c.patient.ageYears !== null ? `, ${c.patient.ageYears}` : ''}</T>
          <T size={14}>{c.chiefComplaint ?? c.title}</T>
          <T size={12} color={colors.muted} style={{ marginBottom: 10 }}>Waiting {timeAgo(c.waitingSince)}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Review" variant="secondary" onPress={() => router.push(`/consultation/${c.encounterId}`)} />
            <Button title="Accept" style={{ flex: 1 }} loading={accept.isPending && accept.variables === c.encounterId} onPress={() => accept.mutate(c.encounterId)} />
          </View>
        </Card>
      ))}
      <T weight="bold" size={18} style={{ marginTop: 20, marginBottom: 4 }}>My active cases</T>
      {!mine.data?.length ? <Empty text="No active cases." /> : mine.data.map((e) => <EncounterRow key={e.id} e={e} asDoctor />)}
    </Screen>
  );
}

/** Doctors: patients they treated plus patients who shared their full record with the doctor's hospital. */
export function MyPatients() {
  const [q, setQ] = useState('');
  const search = useDebounced(q.trim(), 300);
  const list = useMyPatients(search);
  return (
    <Screen>
      <H1>My patients</H1>
      <Sub>Patients you treated, and patients who shared their full record with your hospital.</Sub>
      <Field label="Search" value={q} onChangeText={setQ} />
      {list.isLoading ? <Loader /> : !list.data?.length ? <Empty text="No patients yet." /> : list.data.map((p) => (
        <Pressable accessibilityRole="button" key={p.id} onPress={() => router.push(`/patient/${p.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T weight="bold">{p.firstName} {p.lastName}</T>
            <T size={13} color={colors.muted}>{[p.ageYears !== null ? `${p.ageYears} yrs` : null, p.sex?.toLowerCase(), `${p.consultations} consultation(s)`].filter(Boolean).join(' · ')}</T>
            <T size={12} color={colors.muted}>{p.basis === 'TREATING_DOCTOR' ? 'Your patient' : p.basis === 'CARE_TEAM' ? 'Your hospital’s patient' : 'Shared with your hospital'}{p.lastSeenAt ? ` · ${timeAgo(p.lastSeenAt)}` : ''}</T>
          </View>
          <TriagePill level={p.lastTriageLevel} />
        </Pressable>
      ))}
    </Screen>
  );
}

/** The Patients tab: doctors see "My patients"; hospitals see their consenting patients. */
export function PatientsTab() {
  const me = useMe();
  return me.role === 'DOCTOR' ? <MyPatients /> : <HospitalPatients />;
}

export function PatientRecord() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const q = usePatientRecord(id);
  if (q.isLoading) return <Loader />;
  if (!q.data) return <Screen><ErrorText error={q.error ?? new Error('Not found')} /></Screen>;
  const { patient, profile, encounters, prescriptions, appointments, basisLabel, accessUntil } = q.data;
  const row = (k: string, v: unknown) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: 12 }}><T color={colors.muted} size={14}>{k}</T><T size={14} style={{ flexShrink: 1, textAlign: 'right' }}>{v == null || v === '' ? '—' : String(v)}</T></View>;
  return (
    <Screen>
      <H1>{patient.firstName} {patient.lastName}</H1>
      <View style={{ backgroundColor: '#ecfdf3', padding: 10, borderRadius: 8, marginBottom: 14 }}>
        <T size={13} color="#067647"><T size={13} weight="bold" color="#067647">Access basis: </T>{basisLabel}.{accessUntil ? ` Access ends ${fmtDateTime(accessUntil)}.` : ''} This view is recorded and visible to the patient. History covers every hospital and doctor.</T>
      </View>
      <Card style={{ marginBottom: 12 }}>
        {row('Age', profile?.ageYears)}{row('Sex', profile?.sex?.toLowerCase())}{row('Genotype', profile?.genotype)}{row('Blood group', profile?.bloodGroup)}
        {row('Allergies', profile?.allergies.map((a) => a.substance).join(', '))}{row('Medicines', profile?.medications.map((m) => m.name).join(', '))}{row('Conditions', profile?.conditions.map((c) => c.name).join(', '))}
        {row('Emergency contact', profile?.emergencyContactName ? `${profile.emergencyContactName} ${profile.emergencyContactPhone ?? ''}` : null)}
      </Card>
      <T weight="bold" size={18} style={{ marginBottom: 4 }}>Consultations</T>
      {encounters.map((e) => (
        <View key={e.id} style={{ borderBottomWidth: 1, borderColor: colors.line, paddingBottom: 8 }}>
          <EncounterRow e={e} />
          {e.summary && <T size={13} color={colors.muted}>Note: {e.summary.presenting_complaint}{e.summary.red_flags.length ? ` · red flags: ${e.summary.red_flags.join(', ')}` : ''}</T>}
          {!!e.triage.length && <T size={12} color={colors.muted}>Triage: {e.triage.map((t) => t.level).join(' → ')}</T>}
        </View>
      ))}
      <T weight="bold" size={18} style={{ marginTop: 16, marginBottom: 4 }}>Prescriptions</T>
      {!prescriptions.length ? <T color={colors.muted}>None.</T> : prescriptions.map((p) => <T key={p.id} size={14} style={{ marginBottom: 4 }}>• {fmtDateTime(p.issuedAt)} — {p.items.map((i) => `${i.drugName} ${i.dose}, ${i.frequency}`).join('; ')}{p.revokedAt ? ' (revoked)' : ''}</T>)}
      <T weight="bold" size={18} style={{ marginTop: 16, marginBottom: 4 }}>Appointments</T>
      {!appointments.length ? <T color={colors.muted}>None.</T> : appointments.map((a) => <T key={a.id} size={14}>• {fmtDateTime(a.startsAt)} · {a.doctorName} · {a.status.toLowerCase()}</T>)}
    </Screen>
  );
}
