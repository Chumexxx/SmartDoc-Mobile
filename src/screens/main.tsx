import { useState } from 'react';
import { Alert, Image, Linking, Modal, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap, firstFieldError, type EncounterSummary } from '../api/client';
import { downloadAndShare } from '../download';
import { useAuth, useMe } from '../auth/AuthContext';
import { cache } from '../offline/db';
import { Button, Card, Empty, ErrorText, Field, H1, Loader, Pill, Screen, StatusPill, Sub, T, TriagePill, colors, fmtDateTime, timeAgo } from '../ui';
import { LanguageRow } from './auth';

const errAlert = (e: Error) => Alert.alert('', firstFieldError(e) ?? e.message);

/** Fetch with an offline fallback to the last cached copy. */
function useCached<T>(key: string[], fn: () => Promise<T>, enabled = true) {
  return useQuery({
    queryKey: key,
    enabled,
    queryFn: async () => {
      try { const v = await fn(); void cache.set(key.join(':'), v); return v; } catch (e) {
        const c = await cache.get<T>(key.join(':'));
        if (c) return c;
        throw e;
      }
    },
  });
}

function EncounterRow({ e, asDoctor }: { e: EncounterSummary; asDoctor?: boolean }) {
  return (
    <Pressable onPress={() => router.push(`/consultation/${e.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <T weight="bold" numberOfLines={1}>{asDoctor ? `${e.patient.firstName} ${e.patient.lastName}` : e.title}</T>
        <T size={13} color={colors.muted} numberOfLines={1}>{e.chiefComplaint ?? '—'}</T>
        <T size={11} color={colors.muted}>{timeAgo(e.lastMessageAt ?? e.createdAt)}</T>
      </View>
      <View style={{ gap: 4, alignItems: 'flex-end' }}><StatusPill status={e.status} /><TriagePill level={e.triageLevel} /></View>
    </Pressable>
  );
}

// ─── Home (role-specific) ──────────────────────────────────────────────────

export function Home() {
  const me = useMe();
  if (me.role === 'PATIENT') return <PatientHome />;
  if (me.role === 'DOCTOR') return <DoctorHome />;
  if (me.role === 'ADMIN' || me.role === 'SUPER_ADMIN') return <AdminHome />;
  return <HospitalHome />;
}

function PatientHome() {
  const me = useMe();
  const { t, i18n } = useTranslation();
  const list = useCached(['encounters', 'recent'], async () => unwrap(await api.GET('/api/v1/encounters', { params: { query: { page: 1, pageSize: 5 } } })));
  const start = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/encounters', { body: { channel: 'MOBILE', language: i18n.language as 'en' } })),
    onSuccess: (e) => router.push(`/consultation/${e.id}`),
    onError: errAlert,
  });
  return (
    <Screen>
      <T weight="bold" size={22}>{t('patient.greeting', { name: me.firstName })}</T>
      <T color={colors.muted} style={{ marginBottom: 16 }}>{t('patient.howAreYou')}</T>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 24 }}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={20}>{t('patient.healthCheck')}</T>
          <T size={14} color={colors.muted} style={{ marginBottom: 12 }}>{t('patient.healthCheckDesc')}</T>
          <Button title={`${t('patient.startNow')} ✦`} loading={start.isPending} onPress={() => start.mutate()} style={{ alignSelf: 'flex-start' }} />
        </View>
        <Image source={require('../../assets/humanhealth.png')} style={{ width: 90, height: 90 }} resizeMode="contain" />
      </Card>
      <T weight="bold" size={18} style={{ marginBottom: 6 }}>{t('patient.latest')}</T>
      {list.isLoading ? <Loader /> : !list.data?.length ? <Empty text={t('patient.noActivity')} /> : list.data.map((e) => <EncounterRow key={e.id} e={e} />)}
      <T size={12} color={colors.muted} style={{ marginTop: 24, textAlign: 'center' }}>{t('common.emergencyLine')}</T>
    </Screen>
  );
}

function DoctorHome() {
  const me = useMe();
  const { reloadUser } = useAuth();
  const qc = useQueryClient();
  const queue = useQuery({ queryKey: ['queue'], queryFn: async () => unwrap(await api.GET('/api/v1/clinical/queue')), refetchInterval: 30_000 });
  const mine = useCached(['encounters', 'open'], async () => unwrap(await api.GET('/api/v1/encounters', { params: { query: { page: 1, pageSize: 20, active: true } } })));
  const duty = useMutation({ mutationFn: async (onDuty: boolean) => unwrap(await api.POST('/api/v1/doctors/me/duty', { body: { onDuty } })), onSuccess: () => void reloadUser(), onError: errAlert });
  const accept = useMutation({ mutationFn: async (id: string) => unwrap(await api.POST('/api/v1/clinical/encounters/{id}/accept', { params: { path: { id } } })), onSuccess: (_r, id) => { void qc.invalidateQueries({ queryKey: ['queue'] }); router.push(`/consultation/${id}`); }, onError: errAlert });
  const verified = me.doctor?.verificationStatus === 'VERIFIED';
  return (
    <Screen>
      <H1>Hi, Dr {me.lastName}</H1>
      {verified ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <T color={colors.muted}>{me.doctor?.onDuty ? 'On duty — receiving new cases' : 'Off duty'}</T>
          <Switch value={!!me.doctor?.onDuty} onValueChange={(v) => duty.mutate(v)} />
        </View>
      ) : <Sub>Your MDCN licence is awaiting verification.</Sub>}
      <T weight="bold" size={18} style={{ marginBottom: 8 }}>Waiting for a doctor</T>
      {queue.isLoading ? <Loader /> : !queue.data?.length ? <Empty text="No one is waiting right now." /> : queue.data.map((c) => (
        <Card key={c.encounterId} style={{ marginBottom: 8, backgroundColor: c.triageLevel === 'RED' ? colors.redBg : colors.surface }}>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}><TriagePill level={c.triageLevel} />{c.overdue && <Pill label="Overdue" tone="red" />}</View>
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

const useHospitalId = () => {
  const me = useMe();
  return me.memberships.find((m) => m.role !== 'DOCTOR')?.hospitalId ?? me.memberships[0]?.hospitalId ?? '';
};

function Stat({ label, value, alert }: { label: string; value: number | string; alert?: boolean }) {
  return <Card style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: alert ? colors.redBg : colors.surface }}><T size={12} color={colors.muted}>{label}</T><T weight="bold" size={26}>{value}</T></Card>;
}

function HospitalHome() {
  const me = useMe();
  const hospitalId = useHospitalId();
  const m = me.memberships.find((x) => x.hospitalId === hospitalId);
  const d = useQuery({ queryKey: ['hospital-dashboard', hospitalId], enabled: !!hospitalId, refetchInterval: 30_000, queryFn: async () => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/dashboard', { params: { path: { hospitalId } } })) });
  return (
    <Screen>
      <H1>{m?.hospitalName ?? 'Hospital'}</H1>
      <Sub>{m?.hospitalVerified ? 'Live overview' : 'Awaiting SmartDoc verification'}</Sub>
      {d.isLoading ? <Loader /> : d.error ? <ErrorText error={d.error} /> : d.data && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Stat label="Emergency (active)" value={d.data.activeByTriage.RED} alert={d.data.activeByTriage.RED > 0} />
          <Stat label="Very urgent" value={d.data.activeByTriage.ORANGE} />
          <Stat label="Waiting for doctor" value={d.data.waitingForDoctor} />
          <Stat label="Past response time" value={d.data.slaBreaches} alert={d.data.slaBreaches > 0} />
          <Stat label="Doctors on duty" value={`${d.data.doctorsOnDuty}/${d.data.doctorsTotal}`} />
          <Stat label="Licence checks pending" value={d.data.doctorsPendingVerification} />
          <Stat label="Consenting patients" value={d.data.consentedPatients} />
          <Stat label="Appointments today" value={d.data.appointmentsToday} />
        </View>
      )}
    </Screen>
  );
}

type Metric = { current: number | null; previous: number | null; change: number | null; changePct: number | null };
const fmtSecs = (v: number | null) => (v === null ? '—' : v < 60 ? `${Math.round(v)}s` : v < 3600 ? `${Math.floor(v / 60)}m ${Math.round(v % 60)}s` : `${(v / 3600).toFixed(1)}h`);

/** Headline number plus its change against the previous period (arrow and words, not colour alone). */
function DeltaStat({ label, m, format = (v) => (v === null ? '—' : v.toLocaleString('en-NG')), goodWhen = 'up' }: { label: string; m: Metric; format?: (v: number | null) => string; goodWhen?: 'up' | 'down' | 'neither' }) {
  const ch = m.change;
  const good = ch === null || ch === 0 || goodWhen === 'neither' ? null : (ch > 0) === (goodWhen === 'up');
  const pct = m.changePct === null ? null : `${m.changePct > 0 ? '+' : ''}${m.changePct.toFixed(1)}%`;
  return (
    <Card style={{ flexBasis: '47%', flexGrow: 1 }}>
      <T size={12} color={colors.muted}>{label}</T>
      <T weight="bold" size={24}>{format(m.current)}</T>
      <T size={11} color={good === null ? colors.muted : good ? '#006300' : colors.red}>
        {ch === null ? 'No comparison' : `${ch > 0 ? '▲' : ch < 0 ? '▼' : '■'} ${pct ?? format(ch)} vs ${format(m.previous)}`}
      </T>
    </Card>
  );
}

const SLA_TONE = { ok: ['green', 'on time'], due_soon: ['orange', 'due soon'], breached: ['red', 'overdue'] } as const;

function AdminHome() {
  const [period, setPeriod] = useState<'last_7' | 'last_30' | 'last_90'>('last_30');
  const query = { params: { query: { period, compare: 'previous_period' as const, groupBy: 'auto' as const } } };
  const ov = useQuery({ queryKey: ['an-overview', period], queryFn: async () => unwrap(await api.GET('/api/v1/admin/analytics/overview', query)) });
  const ops = useQuery({ queryKey: ['an-ops', period], refetchInterval: 60_000, queryFn: async () => unwrap(await api.GET('/api/v1/admin/analytics/operations', query)) });
  const att = useQuery({ queryKey: ['admin-attention'], refetchInterval: 60_000, queryFn: async () => unwrap(await api.GET('/api/v1/admin/attention')) });
  const naira = (k: number | null) => (k === null ? '—' : `₦${(k / 100).toLocaleString('en-NG')}`);
  const pctF = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}%`);
  return (
    <Screen>
      <H1>Platform overview</H1>
      <Sub>Aggregated figures only. Clinical records are not accessible from the admin console. Full analytics are on the web console.</Sub>

      {att.data && (att.data.overdueCases.length > 0 || att.data.hospitalsToVerify.length > 0 || att.data.doctorsToVerify.length > 0) && (
        <Card style={{ marginTop: 12, backgroundColor: att.data.overdueCases.length ? colors.redBg : colors.surface }}>
          <T weight="bold">Needs attention</T>
          {att.data.overdueCases.length > 0 && <T size={13} color={colors.red}>⚠ {att.data.overdueCases.length} patient(s) waiting past their triage target</T>}
          {[...att.data.hospitalsToVerify.map((h) => ({ id: h.id, name: h.name, kind: 'Hospital', state: h.state, age: h.ageHours })), ...att.data.doctorsToVerify.map((d) => ({ id: d.id, name: d.name, kind: 'Licence', state: d.state, age: d.ageHours }))].slice(0, 8).map((x) => (
            <Pressable key={x.id} onPress={() => router.push('/(tabs)/verify')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, gap: 8 }}>
              <T size={13} style={{ flex: 1 }} numberOfLines={1}>{x.kind}: {x.name}</T>
              <T size={11} color={colors.muted}>{x.age < 48 ? `${x.age}h` : `${Math.round(x.age / 24)}d`}</T>
              <Pill label={SLA_TONE[x.state][1]} tone={SLA_TONE[x.state][0]} />
            </Pressable>
          ))}
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 12 }}>
        {(['last_7', 'last_30', 'last_90'] as const).map((p) => (
          <Pressable key={p} onPress={() => setPeriod(p)} style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: period === p ? colors.ink : colors.surface }}>
            <T size={13} color={period === p ? colors.white : colors.ink}>{p.replace('last_', '')} days</T>
          </Pressable>
        ))}
      </View>
      {ov.isLoading ? <Loader /> : ov.error ? <ErrorText error={ov.error} /> : ov.data && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <DeltaStat label="Consultations" m={ov.data.kpis.consultations} />
          <DeltaStat label="Emergencies" m={ov.data.kpis.emergencies} goodWhen="neither" />
          <DeltaStat label="Reached a doctor" m={ov.data.kpis.reachedDoctorPct} format={pctF} />
          <DeltaStat label="Fees collected" m={ov.data.kpis.revenueKobo} format={naira} />
          <DeltaStat label="New patients" m={ov.data.kpis.newPatients} />
          <DeltaStat label="Active patients" m={ov.data.kpis.activePatients} />
        </View>
      )}
      {ops.data && (
        <>
          <T weight="bold" style={{ marginTop: 16, marginBottom: 8 }}>Response times</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <DeltaStat label="Median time to a doctor" m={ops.data.overall.timeToAccept.p50} format={fmtSecs} goodWhen="down" />
            <DeltaStat label="Within triage target" m={ops.data.overall.slaMetPct} format={pctF} />
          </View>
          <T size={13} color={colors.muted} style={{ marginTop: 8 }}>
            Now: {ops.data.live.waiting.reduce((s, w) => s + w.waiting, 0)} waiting · {ops.data.live.doctorsOnDuty} of {ops.data.live.verifiedDoctors} doctors on duty
          </T>
        </>
      )}
    </Screen>
  );
}

// ─── Lists ─────────────────────────────────────────────────────────────────

export function Consultations() {
  const me = useMe();
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const q = useCached(['encounters', open ? 'open' : 'closed'], async () => unwrap(await api.GET('/api/v1/encounters', { params: { query: { page: 1, pageSize: 50, active: open } } })));
  return (
    <Screen>
      <H1>{me.role === 'DOCTOR' ? 'My cases' : t('nav.consultations')}</H1>
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 12 }}>
        {[true, false].map((v) => <Pressable key={String(v)} onPress={() => setOpen(v)} style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: open === v ? colors.ink : colors.surface }}><T size={13} color={open === v ? colors.white : colors.ink}>{v ? 'Open' : 'Closed'}</T></Pressable>)}
      </View>
      {q.isLoading ? <Loader /> : !q.data?.length ? <Empty text={t('patient.noActivity')} /> : q.data.map((e) => <EncounterRow key={e.id} e={e} asDoctor={me.role === 'DOCTOR'} />)}
    </Screen>
  );
}


export function Prescriptions() {
  const { t } = useTranslation();
  const q = useCached(['prescriptions'], async () => unwrap(await api.GET('/api/v1/clinical/prescriptions')));
  return (
    <Screen>
      <H1>{t('nav.prescriptions')}</H1>
      {q.isLoading ? <Loader /> : !q.data?.length ? <Empty text={t('prescriptions.none')} /> : q.data.map((p) => (
        <Card key={p.id} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T weight="bold">Dr {p.doctor.firstName} {p.doctor.lastName}</T>{p.revokedAt && <Pill label={t('prescriptions.revoked')} tone="red" />}</View>
          <T size={12} color={colors.muted} style={{ marginBottom: 6 }}>{fmtDateTime(p.issuedAt)}</T>
          {p.items.map((i) => <T key={i.id} size={14}>• <T weight="bold" size={14}>{i.drugName}{i.strength ? ` ${i.strength}` : ''}</T> — {i.dose}, {i.frequency}{i.durationDays ? `, ${i.durationDays} days` : ''}</T>)}
          <Button title={t('prescriptions.download')} variant="secondary" style={{ marginTop: 10 }} onPress={() => void downloadAndShare(`/api/v1/clinical/prescriptions/${p.id}/pdf`, `prescription-${p.id.slice(0, 8)}.pdf`, 'application/pdf')} />
        </Card>
      ))}
    </Screen>
  );
}

export function Appointments() {
  const me = useMe();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [doctorId, setDoctorId] = useState('');
  const appts = useCached(['appointments'], async () => unwrap(await api.GET('/api/v1/appointments', { params: { query: { upcoming: true } } })));
  const doctors = useQuery({ queryKey: ['doctors'], enabled: me.role === 'PATIENT', queryFn: async () => unwrap(await api.GET('/api/v1/doctors', { params: { query: {} } })) });
  const slots = useQuery({ queryKey: ['slots', doctorId || me.id], enabled: me.role === 'DOCTOR' || !!doctorId, queryFn: async () => unwrap(await api.GET('/api/v1/doctors/{id}/availability', { params: { path: { id: doctorId || me.id } } })) });
  const book = useMutation({ mutationFn: async (slotId: string) => unwrap(await api.POST('/api/v1/appointments', { body: { slotId } })), onSuccess: () => { Alert.alert('Booked'); void qc.invalidateQueries({ queryKey: ['appointments'] }); void qc.invalidateQueries({ queryKey: ['slots'] }); }, onError: errAlert });
  const change = useMutation({ mutationFn: async (v: { id: string; status: 'CANCELLED' | 'COMPLETED' }) => unwrap(await api.PATCH('/api/v1/appointments/{id}', { params: { path: { id: v.id } }, body: { status: v.status } })), onSuccess: () => void qc.invalidateQueries({ queryKey: ['appointments'] }), onError: errAlert });
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const addSlots = useMutation({
    mutationFn: async () => {
      const first = new Date(`${date}T${time}:00`);
      return unwrap(await api.POST('/api/v1/doctors/me/availability', { body: { slots: Array.from({ length: 4 }, (_, i) => ({ startsAt: new Date(first.getTime() + i * 30 * 60_000).toISOString(), endsAt: new Date(first.getTime() + (i + 1) * 30 * 60_000).toISOString() })) } }));
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['slots'] }),
    onError: errAlert,
  });
  return (
    <Screen>
      <H1>{me.role === 'DOCTOR' ? 'Schedule' : t('nav.appointments')}</H1>
      {!appts.data?.length ? <Empty text={t('appointments.none')} /> : appts.data.map((a) => (
        <Card key={a.id} style={{ marginVertical: 4 }}>
          <T weight="bold">{me.role === 'DOCTOR' ? `${a.patient.firstName} ${a.patient.lastName}` : `Dr ${a.doctor.firstName} ${a.doctor.lastName}`}</T>
          <T size={13} color={colors.muted}>{fmtDateTime(a.startsAt)}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {me.role === 'DOCTOR' && <Button title="Done" variant="secondary" onPress={() => change.mutate({ id: a.id, status: 'COMPLETED' })} />}
            <Button title={t('appointments.cancel')} variant="ghost" onPress={() => change.mutate({ id: a.id, status: 'CANCELLED' })} />
          </View>
        </Card>
      ))}
      <T weight="bold" size={18} style={{ marginTop: 20, marginBottom: 8 }}>{me.role === 'DOCTOR' ? 'Add 4 × 30-minute slots' : t('appointments.book')}</T>
      {me.role === 'PATIENT' ? (
        <>
          {doctors.data?.map((d) => <Pressable key={d.id} onPress={() => setDoctorId(d.id)} style={{ padding: 10, borderRadius: 8, marginBottom: 6, backgroundColor: doctorId === d.id ? colors.ink : colors.surface }}><T color={doctorId === d.id ? colors.white : colors.ink}>Dr {d.firstName} {d.lastName}{d.specialty ? ` · ${d.specialty}` : ''}</T></Pressable>)}
          {doctorId && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{slots.data?.filter((s) => !s.booked).map((s) => <Button key={s.id} title={fmtDateTime(s.startsAt)} variant="secondary" onPress={() => book.mutate(s.id)} />)}</View>}
        </>
      ) : (
        <>
          <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-12-01" />
          <Field label="First slot (HH:MM)" value={time} onChangeText={setTime} />
          <Button title="Add slots" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(date)} loading={addSlots.isPending} onPress={() => addSlots.mutate()} />
          {slots.data?.map((s) => <T key={s.id} size={13} style={{ marginTop: 6 }}>{fmtDateTime(s.startsAt)}{s.booked ? ' · booked' : ''}</T>)}
        </>
      )}
    </Screen>
  );
}

export function Notifications() {
  const q = useQuery({ queryKey: ['notifications', 'list'], queryFn: async () => unwrap(await api.GET('/api/v1/me/notifications', { params: { query: { page: 1, pageSize: 50, unreadOnly: false } } })) });
  return (
    <Screen>
      <H1>Notifications</H1>
      {q.isLoading ? <Loader /> : !q.data?.items.length ? <Empty text="Nothing yet." /> : q.data.items.map((n) => {
        const encounterId = (n.data as { encounterId?: string } | null)?.encounterId;
        return <Pressable key={n.id} onPress={() => encounterId && router.push(`/consultation/${encounterId}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}><T weight={n.readAt ? 'regular' : 'bold'}>{n.title}</T><T size={13} color={colors.muted}>{n.body} · {timeAgo(n.createdAt)}</T></Pressable>;
      })}
    </Screen>
  );
}

export function PatientRecord() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['patient-record', id], queryFn: async () => unwrap(await api.GET('/api/v1/clinical/patients/{id}', { params: { path: { id } } })) });
  if (q.isLoading) return <Loader />;
  if (!q.data) return <Screen><ErrorText error={q.error ?? new Error('Not found')} /></Screen>;
  const { patient, profile, encounters, prescriptions, appointments, basisLabel, accessUntil } = q.data;
  const row = (k: string, v: unknown) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: 12 }}><T color={colors.muted} size={14}>{k}</T><T size={14} style={{ flexShrink: 1, textAlign: 'right' }}>{v == null || v === '' ? '—' : String(v)}</T></View>;
  return (
    <Screen>
      <H1>{patient.firstName} {patient.lastName}</H1>
      <View style={{ backgroundColor: '#ecfdf3', padding: 10, borderRadius: 8, marginBottom: 14 }}>
        <T size={13} color="#067647"><T size={13} weight="bold" color="#067647">Access basis: </T>{basisLabel}.{accessUntil ? " Access ends " + fmtDateTime(accessUntil) + "." : ''} This view is recorded and visible to the patient. History covers every hospital and doctor.</T>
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

// ─── Profile ───────────────────────────────────────────────────────────────

export function Profile() {
  const me = useMe();
  const { t } = useTranslation();
  const { signOut, reloadUser } = useAuth();
  const qc = useQueryClient();
  const patient = me.role === 'PATIENT';
  const profile = useQuery({ queryKey: ['patient-profile'], enabled: patient, queryFn: async () => unwrap(await api.GET('/api/v1/me/patient-profile')) });
  const consents = useQuery({ queryKey: ['consents'], enabled: patient, queryFn: async () => unwrap(await api.GET('/api/v1/me/consents')) });
  const hospitals = useQuery({ queryKey: ['hospitals'], enabled: patient, queryFn: async () => unwrap(await api.GET('/api/v1/hospitals', { params: { query: { page: 1, pageSize: 20 } } })) });
  const [p, setP] = useState<Record<string, string>>({});
  const [allergy, setAllergy] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['patient-profile'] }); void qc.invalidateQueries({ queryKey: ['consents'] }); };
  const saveProfile = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = Object.fromEntries(Object.entries(p).filter(([, v]) => v.trim()));
      if (body.heightCm) body.heightCm = Number(body.heightCm);
      if (body.weightKg) body.weightKg = Number(body.weightKg);
      return unwrap(await api.PATCH('/api/v1/me/patient-profile', { body: body as never }));
    },
    onSuccess: () => { setP({}); refresh(); Alert.alert('Saved'); }, onError: errAlert,
  });
  const addAllergy = useMutation({ mutationFn: async () => unwrap(await api.POST('/api/v1/me/patient-profile/allergies', { body: { substance: allergy } })), onSuccess: () => { setAllergy(''); refresh(); }, onError: errAlert });
  const grant = useMutation({ mutationFn: async (hospitalId: string) => unwrap(await api.POST('/api/v1/me/consents', { body: { hospitalId, scope: 'ENCOUNTERS_ONLY' } })), onSuccess: refresh, onError: errAlert });
  const revoke = useMutation({ mutationFn: async (id: string) => unwrap(await api.DELETE('/api/v1/me/consents/{id}', { params: { path: { id } } })), onSuccess: refresh });
  const changePw = useMutation({ mutationFn: async () => unwrap(await api.POST('/api/v1/auth/password/change', { body: pw })), onSuccess: () => { setPw({ currentPassword: '', newPassword: '' }); Alert.alert('Password changed'); }, onError: errAlert });
  const duty = useMutation({ mutationFn: async (onDuty: boolean) => unwrap(await api.POST('/api/v1/doctors/me/duty', { body: { onDuty } })), onSuccess: () => void reloadUser(), onError: errAlert });
  const pr = profile.data;

  return (
    <Screen>
      <H1>{me.firstName} {me.lastName}</H1>
      <Sub>{me.email}</Sub>
      <T weight="bold" style={{ marginBottom: 4 }}>{t('common.language')}</T>
      <LanguageRow />
      {me.doctor && (
        <Card style={{ marginVertical: 12 }}>
          <T weight="bold">MDCN {me.doctor.mdcnLicenseNumber}</T>
          <T size={13} color={colors.muted}>{me.doctor.verificationStatus.toLowerCase()}</T>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}><T>On duty</T><Switch value={me.doctor.onDuty} disabled={me.doctor.verificationStatus !== 'VERIFIED'} onValueChange={(v) => duty.mutate(v)} /></View>
        </Card>
      )}
      {patient && pr && (
        <>
          <T weight="bold" size={18} style={{ marginTop: 16, marginBottom: 8 }}>{t('profile.medical')}</T>
          <Field label={t('profile.dob')} placeholder={pr.dateOfBirth ?? 'YYYY-MM-DD'} value={p.dateOfBirth ?? ''} onChangeText={(v) => setP({ ...p, dateOfBirth: v })} />
          <Field label={t('profile.genotype')} placeholder={pr.genotype ?? 'AA / AS / SS…'} value={p.genotype ?? ''} onChangeText={(v) => setP({ ...p, genotype: v.toUpperCase() })} autoCapitalize="characters" />
          <Field label={t('profile.bloodGroup')} placeholder={pr.bloodGroup ?? 'O+'} value={p.bloodGroup ?? ''} onChangeText={(v) => setP({ ...p, bloodGroup: v.toUpperCase() })} autoCapitalize="characters" />
          <Field label={t('profile.height')} placeholder={pr.heightCm ? String(pr.heightCm) : ''} value={p.heightCm ?? ''} onChangeText={(v) => setP({ ...p, heightCm: v })} keyboardType="number-pad" />
          <Field label={t('profile.weight')} placeholder={pr.weightKg ? String(pr.weightKg) : ''} value={p.weightKg ?? ''} onChangeText={(v) => setP({ ...p, weightKg: v })} keyboardType="decimal-pad" />
          <Field label={t('profile.emergencyContact')} placeholder={pr.emergencyContactName ?? ''} value={p.emergencyContactName ?? ''} onChangeText={(v) => setP({ ...p, emergencyContactName: v })} />
          <Field label={t('common.phone')} placeholder={pr.emergencyContactPhone ?? ''} value={p.emergencyContactPhone ?? ''} onChangeText={(v) => setP({ ...p, emergencyContactPhone: v })} keyboardType="phone-pad" />
          <Button title={t('common.save')} disabled={!Object.keys(p).length} loading={saveProfile.isPending} onPress={() => saveProfile.mutate()} />
          <T weight="bold" style={{ marginTop: 16 }}>{t('profile.allergies')}</T>
          <T size={14} style={{ marginBottom: 6 }}>{pr.allergies.map((a) => a.substance).join(', ') || t('common.none')}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Field label="" placeholder="Add allergy" value={allergy} onChangeText={setAllergy} /></View><Button title={t('profile.add')} variant="secondary" disabled={!allergy.trim()} onPress={() => addAllergy.mutate()} /></View>

          <T weight="bold" size={18} style={{ marginTop: 16, marginBottom: 8 }}>{t('profile.consents')}</T>
          {consents.data?.filter((c) => !c.revokedAt).map((c) => <View key={c.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}><T>{c.hospitalName}</T><Pressable onPress={() => revoke.mutate(c.id)}><T color={colors.red}>{t('profile.revoke')}</T></Pressable></View>)}
          {hospitals.data?.filter((h) => !consents.data?.some((c) => c.hospitalId === h.id && !c.revokedAt)).slice(0, 5).map((h) => <View key={h.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}><T size={14}>{h.name}</T><Pressable onPress={() => grant.mutate(h.id)}><T weight="medium">Allow</T></Pressable></View>)}
        </>
      )}
      <T weight="bold" size={18} style={{ marginTop: 16, marginBottom: 8 }}>{t('profile.security')}</T>
      <Field label={t('profile.currentPassword')} value={pw.currentPassword} onChangeText={(v) => setPw({ ...pw, currentPassword: v })} secureTextEntry />
      <Field label={t('auth.newPassword')} value={pw.newPassword} onChangeText={(v) => setPw({ ...pw, newPassword: v })} secureTextEntry hint={t('auth.passwordHint')} />
      <Button title={t('profile.changePassword')} variant="secondary" disabled={!pw.currentPassword || !pw.newPassword} loading={changePw.isPending} onPress={() => changePw.mutate()} />
      {!me.mfaEnabled && <Button title={`${t('profile.mfa')}: ${t('profile.enableMfa')}`} variant="secondary" style={{ marginTop: 8 }} onPress={() => router.push('/mfa-setup')} />}
      <T weight="bold" size={18} style={{ marginTop: 16, marginBottom: 8 }}>{t('profile.privacy')}</T>
      <Button title={t('profile.export')} variant="secondary" onPress={() => void downloadAndShare('/api/v1/me/export', 'smartdoc-my-data.json', 'application/json')} />
      {patient && <Button title={t('profile.deleteAccount')} variant="danger" style={{ marginTop: 8 }} onPress={() => {
        if (Platform.OS !== 'ios') return Alert.alert(t('profile.deleteAccount'), 'To protect your account, deletion needs your password: use Profile → Privacy on the SmartDoc website, or the iOS app.');
        Alert.prompt(t('profile.deleteAccount'), t('profile.deleteWarn'), async (password) => {
          try { unwrap(await api.POST('/api/v1/me/delete-account', { body: { password } })); await signOut(); router.replace('/'); } catch (e) { errAlert(e as Error); }
        }, 'secure-text');
      }} />}
      <Button title={t('common.signOut')} variant="ghost" style={{ marginTop: 16 }} onPress={() => void signOut().then(() => router.replace('/'))} />
      <Pressable onPress={() => void Linking.openURL('tel:112')}><T size={12} color={colors.muted} style={{ textAlign: 'center', marginTop: 12 }}>{t('common.emergencyLine')}</T></Pressable>
    </Screen>
  );
}

// ─── Hospital & admin (mobile) ─────────────────────────────────────────────

export function HospitalCases() {
  const hospitalId = useHospitalId();
  const q = useQuery({ queryKey: ['hospital-encounters', hospitalId], queryFn: async () => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/encounters', { params: { path: { hospitalId }, query: { page: 1, pageSize: 100 } } })) });
  return <Screen><H1>Cases</H1><Sub>Routed to your hospital, for consenting patients.</Sub>{q.isLoading ? <Loader /> : !q.data?.length ? <Empty text="No cases." /> : q.data.map((e) => <EncounterRow key={e.id} e={e} asDoctor />)}</Screen>;
}

export function HospitalPatients() {
  const hospitalId = useHospitalId();
  const q = useQuery({ queryKey: ['hospital-patients', hospitalId], queryFn: async () => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/patients', { params: { path: { hospitalId }, query: { page: 1, pageSize: 100 } } })) });
  return (
    <Screen>
      <H1>Patients</H1>
      {q.isLoading ? <Loader /> : !q.data?.length ? <Empty text="No patients have granted access yet." /> : q.data.map((p) => (
        <Pressable key={p.id} disabled={p.scope !== 'FULL_RECORD'} onPress={() => router.push(`/patient/${p.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}>
          <T weight="bold">{p.firstName} {p.lastName}</T><T size={13} color={colors.muted}>{p.scope === 'FULL_RECORD' ? 'Full record' : 'Consultations only'}{p.lastEncounterAt ? ` · ${timeAgo(p.lastEncounterAt)}` : ''}</T>
        </Pressable>
      ))}
    </Screen>
  );
}

export function HospitalTeam() {
  const hospitalId = useHospitalId();
  const qc = useQueryClient();
  const members = useQuery({ queryKey: ['members', hospitalId], queryFn: async () => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/members', { params: { path: { hospitalId }, query: {} } })) });
  const [f, setF] = useState({ email: '', firstName: '', lastName: '' });
  const [role, setRole] = useState<'DOCTOR' | 'STAFF'>('DOCTOR');
  const invite = useMutation({ mutationFn: async () => unwrap(await api.POST('/api/v1/hospitals/{hospitalId}/invites', { params: { path: { hospitalId } }, body: { ...f, role } })), onSuccess: () => { setF({ email: '', firstName: '', lastName: '' }); Alert.alert('Invitation sent'); }, onError: errAlert });
  const verify = useMutation({ mutationFn: async (userId: string) => unwrap(await api.POST('/api/v1/hospitals/{hospitalId}/doctors/{userId}/verification', { params: { path: { hospitalId, userId } }, body: { decision: 'VERIFIED' } })), onSuccess: () => void qc.invalidateQueries({ queryKey: ['members', hospitalId] }), onError: errAlert });
  return (
    <Screen>
      <H1>Team</H1>
      {members.data?.map((m) => (
        <View key={m.userId} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
          <T weight="bold">{m.firstName} {m.lastName} <T size={12} color={colors.muted}>{m.role.toLowerCase()}</T></T>
          {m.doctor && <T size={13} color={colors.muted}>MDCN {m.doctor.mdcnLicenseNumber} · {m.doctor.verificationStatus.toLowerCase()} · {m.doctor.onDuty ? 'on duty' : 'off duty'}</T>}
          {m.doctor?.verificationStatus === 'PENDING' && <Button title="Verify licence" style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => verify.mutate(m.userId)} />}
        </View>
      ))}
      <T weight="bold" size={18} style={{ marginTop: 20, marginBottom: 8 }}>Invite someone</T>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>{(['DOCTOR', 'STAFF'] as const).map((r) => <Pressable key={r} onPress={() => setRole(r)} style={{ padding: 8, borderRadius: 6, backgroundColor: role === r ? colors.ink : colors.surface }}><T color={role === r ? colors.white : colors.ink} size={13}>{r.toLowerCase()}</T></Pressable>)}</View>
      <Field label="First name" value={f.firstName} onChangeText={(v) => setF({ ...f, firstName: v })} />
      <Field label="Last name" value={f.lastName} onChangeText={(v) => setF({ ...f, lastName: v })} />
      <Field label="Email" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} autoCapitalize="none" keyboardType="email-address" />
      <Button title="Send invitation" disabled={!f.email || !f.firstName || !f.lastName} loading={invite.isPending} onPress={() => invite.mutate()} />
      <T size={12} color={colors.muted} style={{ marginTop: 10 }}>Bulk roster import (CSV/Excel) is available on the SmartDoc website.</T>
    </Screen>
  );
}

export function AdminVerify() {
  const qc = useQueryClient();
  const hospitals = useQuery({ queryKey: ['admin-hospitals'], queryFn: async () => unwrap(await api.GET('/api/v1/admin/hospitals', { params: { query: { page: 1, pageSize: 50, status: 'PENDING' } } })) });
  const doctors = useQuery({ queryKey: ['admin-doctors'], queryFn: async () => unwrap(await api.GET('/api/v1/admin/doctors/pending')) });
  const h = useMutation({ mutationFn: async (v: { id: string; decision: 'VERIFIED' | 'REJECTED' }) => unwrap(await api.POST('/api/v1/admin/hospitals/{id}/verification', { params: { path: { id: v.id } }, body: { decision: v.decision } })), onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-hospitals'] }), onError: errAlert });
  const d = useMutation({ mutationFn: async (v: { id: string; decision: 'VERIFIED' | 'REJECTED' }) => unwrap(await api.POST('/api/v1/admin/doctors/{id}/verification', { params: { path: { id: v.id } }, body: { decision: v.decision } })), onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-doctors'] }), onError: errAlert });
  return (
    <Screen>
      <H1>Verification</H1>
      <T weight="bold" size={18} style={{ marginVertical: 8 }}>Hospitals</T>
      {!hospitals.data?.length ? <Empty text="None pending." /> : hospitals.data.map((x) => (
        <Card key={x.id} style={{ marginBottom: 8 }}><T weight="bold">{x.name}</T><T size={13} color={colors.muted}>Reg. {x.registrationNumber} · {x.documentIds.length} document(s)</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button title="Approve" onPress={() => h.mutate({ id: x.id, decision: 'VERIFIED' })} /><Button title="Reject" variant="secondary" onPress={() => h.mutate({ id: x.id, decision: 'REJECTED' })} /></View></Card>
      ))}
      <T weight="bold" size={18} style={{ marginVertical: 8 }}>Doctors</T>
      {!doctors.data?.length ? <Empty text="None pending." /> : doctors.data.map((x) => (
        <Card key={x.userId} style={{ marginBottom: 8 }}><T weight="bold">Dr {x.firstName} {x.lastName}</T><T size={13} color={colors.muted}>MDCN {x.mdcnLicenseNumber} · {x.hospitals.join(', ')}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button title="Verified" onPress={() => d.mutate({ id: x.userId, decision: 'VERIFIED' })} /><Button title="Reject" variant="secondary" onPress={() => d.mutate({ id: x.userId, decision: 'REJECTED' })} /></View></Card>
      ))}
    </Screen>
  );
}

type UserAction = 'SUSPENDED' | 'ACTIVE' | 'DELETE' | 'PROMOTE' | 'DEMOTE';
const ACTION_TITLE: Record<UserAction, string> = { SUSPENDED: 'Suspend account', ACTIVE: 'Reactivate account', DELETE: 'Delete account', PROMOTE: 'Make administrator', DEMOTE: 'Remove administrator' };

/** Shows only actions the API allows: super admin is protected; only the super admin manages admins. */
export function AdminUsers() {
  const me = useMe();
  const isSuper = me.role === 'SUPER_ADMIN';
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<{ id: string; email: string; action: UserAction } | null>(null);
  const [reason, setReason] = useState('');
  const users = useQuery({ queryKey: ['admin-users', q], queryFn: async () => unwrap(await api.GET('/api/v1/admin/users', { params: { query: { page: 1, pageSize: 50, q: q || undefined } } })) });
  const act = useMutation({
    mutationFn: async () => {
      if (!target) return;
      const req = { params: { path: { id: target.id } }, body: { reason } };
      if (target.action === 'DELETE') return unwrap(await api.POST('/api/v1/admin/users/{id}/delete', req));
      if (target.action === 'PROMOTE') return unwrap(await api.POST('/api/v1/admin/users/{id}/promote', req));
      if (target.action === 'DEMOTE') return unwrap(await api.POST('/api/v1/admin/users/{id}/demote', req));
      return unwrap(await api.POST('/api/v1/admin/users/{id}/status', { params: { path: { id: target.id } }, body: { status: target.action, reason } }));
    },
    onSuccess: () => { setTarget(null); setReason(''); void qc.invalidateQueries({ queryKey: ['admin-users'] }); },
    onError: errAlert,
  });
  const link = (label: string, onPress: () => void, color: string = colors.ink) => <Pressable key={label} onPress={onPress} style={{ paddingVertical: 4 }}><T size={13} color={color}>{label}</T></Pressable>;
  return (
    <Screen>
      <H1>Users</H1>
      {isSuper && <Sub>You are the super admin: you can promote users to administrator.</Sub>}
      <Field label="Search" value={q} onChangeText={setQ} autoCapitalize="none" />
      {users.data?.items.map((u) => {
        const protectedRow = u.id === me.id || u.role === 'SUPER_ADMIN' || (u.role === 'ADMIN' && !isSuper) || u.status === 'DEACTIVATED';
        const open = (action: UserAction) => setTarget({ id: u.id, email: u.email, action });
        return (
          <View key={u.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
            <T weight="bold" size={14}>{u.firstName} {u.lastName}{u.id === me.id ? ' (you)' : ''}</T>
            <T size={12} color={colors.muted}>{u.email} · {u.role.replace('_', ' ').toLowerCase()} · {u.status.toLowerCase()}</T>
            {protectedRow ? <T size={12} color={colors.muted}>{u.role === 'SUPER_ADMIN' ? 'Protected' : u.role === 'ADMIN' && u.id !== me.id ? 'Super admin only' : ''}</T> : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {isSuper && u.role !== 'ADMIN' && u.status === 'ACTIVE' && link('Make admin', () => open('PROMOTE'))}
                {isSuper && u.role === 'ADMIN' && link('Remove admin', () => open('DEMOTE'))}
                {u.status === 'ACTIVE' && link('Suspend', () => open('SUSPENDED'), colors.red)}
                {u.status === 'SUSPENDED' && link('Reactivate', () => open('ACTIVE'))}
                {link('Delete', () => open('DELETE'), colors.red)}
              </View>
            )}
          </View>
        );
      })}
      <Modal visible={!!target} transparent animationType="slide" onRequestClose={() => setTarget(null)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' }}>
          <View style={{ backgroundColor: colors.white, padding: 20, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
            <T weight="bold" size={18}>{target ? ACTION_TITLE[target.action] : ''}</T>
            <T size={13} color={colors.muted} style={{ marginBottom: 12 }}>{target?.email}</T>
            <Field label="Reason (recorded in the audit log)" value={reason} onChangeText={setReason} multiline />
            <Button title="Confirm" variant={target?.action === 'DELETE' || target?.action === 'SUSPENDED' ? 'danger' : 'primary'} disabled={reason.trim().length < 3} loading={act.isPending} onPress={() => act.mutate()} />
            <Button title="Cancel" variant="ghost" onPress={() => setTarget(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

/** Audit trail for platform admins: hash-chain integrity status and a searchable list. */
export function AdminAudit() {
  const [who, setWho] = useState('');
  const [patient, setPatient] = useState('');
  const [clinicalOnly, setClinicalOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const verify = useQuery({ queryKey: ['audit-verify'], queryFn: async () => unwrap(await api.GET('/api/v1/admin/audit/verify')) });
  const list = useQuery({
    queryKey: ['audit', who, patient, clinicalOnly],
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/audit', { params: { query: { page: 1, pageSize: 50, actor: who || undefined, patient: patient || undefined, clinicalOnly: clinicalOnly || undefined } } })),
  });
  const ok = verify.data?.ok;
  return (
    <Screen>
      <H1>Audit trail</H1>
      <Sub>Every sign-in, record view and change. Entries can't be edited, and viewing this screen is recorded.</Sub>
      <Card style={{ marginBottom: 14, backgroundColor: ok === false ? colors.redBg : '#ecfdf3' }} onPress={() => void verify.refetch()}>
        <T weight="bold" color={ok === false ? colors.red : '#067647'}>{verify.isLoading ? 'Verifying…' : ok ? 'Chain intact' : ok === false ? 'Tampering detected' : 'Could not verify'}</T>
        <T size={13} color={colors.muted}>
          {ok ? `${verify.data!.checked} entries verified — none edited, inserted or removed.` : ok === false ? `At entry #${verify.data!.firstBrokenId}: ${verify.data!.problem}` : ''} Tap to re-check.
        </T>
      </Card>
      <Field label="Who" value={who} onChangeText={setWho} autoCapitalize="none" placeholder="Name or email" />
      <Field label="Patient" value={patient} onChangeText={setPatient} autoCapitalize="none" placeholder="Name or email" />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}><T size={14}>Health data only</T><Switch value={clinicalOnly} onValueChange={setClinicalOnly} /></View>
      {list.isLoading ? <Loader /> : list.error ? <ErrorText error={list.error} /> : !list.data?.items.length ? <Empty text="No entries." /> : (
        <>
          <T size={12} color={colors.muted}>{list.data.total} entries · newest first</T>
          {list.data.items.map((r) => (
            <Pressable key={r.id} onPress={() => setOpenId(openId === r.id ? null : r.id)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><T weight="bold" size={14} style={{ flex: 1 }}>{r.description}</T>{r.clinical && <Pill label="health data" tone="orange" />}</View>
              <T size={13}>{r.actor ? `${r.actor.name} (${r.actor.role.replace('_', ' ').toLowerCase()})` : 'System'}{r.patient ? ` → ${r.patient.name}` : ''}</T>
              <T size={12} color={colors.muted}>{fmtDateTime(r.at)} · {r.ip ?? 'no IP'}</T>
              {openId === r.id && (
                <View style={{ marginTop: 6, backgroundColor: colors.surface, padding: 8, borderRadius: 6 }}>
                  <T size={11} color={colors.muted}>{r.action} · #{r.id}</T>
                  {r.metadata !== null && <T size={11}>{JSON.stringify(r.metadata)}</T>}
                  <T size={10} color={colors.muted}>hash {r.hash ?? 'not chained'}</T>
                </View>
              )}
            </Pressable>
          ))}
        </>
      )}
    </Screen>
  );
}

/** Doctors: patients they treated plus patients who shared their full record with the doctor's hospital. */
export function MyPatients() {
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['my-patients', q], queryFn: async () => unwrap(await api.GET('/api/v1/clinical/patients', { params: { query: { q: q || undefined } } })) });
  return (
    <Screen>
      <H1>My patients</H1>
      <Sub>Patients you treated, and patients who shared their full record with your hospital.</Sub>
      <Field label="Search" value={q} onChangeText={setQ} />
      {list.isLoading ? <Loader /> : !list.data?.length ? <Empty text="No patients yet." /> : list.data.map((p) => (
        <Pressable key={p.id} onPress={() => router.push(`/patient/${p.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', gap: 10 }}>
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

/** The Patients tab: doctors see "My patients"; hospital staff see the hospital's consenting patients. */
export function PatientsTab() {
  const me = useMe();
  return me.role === 'DOCTOR' ? <MyPatients /> : <HospitalPatients />;
}
