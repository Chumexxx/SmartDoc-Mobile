import { useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useMe } from '../auth/AuthContext';
import { adminService } from '../services/admin.service';
import { keys } from '../hooks/keys';
import {
  useAdminHospitals, useAdminUsers, useAnalytics, useAttention, useAuditIntegrity, useCloseHospitalAsAdmin, usePendingDoctors, useUserAction, useVerifyDoctorLicence,
  useVerifyHospital, type UserAction,
} from '../hooks/admin';
import { useCannedReplies, useDeskAgents, useDeskMetrics, useDeskNote, useDeskQueue, useDeskReply, useDeskTicket, useDeskUpdate, useRenderCanned, useSupportInfo, type DeskQuery } from '../hooks/support';
import { BackLink, Chips, Consequences, Row, SectionTitle, Sheet, errAlert, useDebounced } from '../components/common';
import { Markdown } from '../components/Markdown';
import { Button, Card, Empty, ErrorText, Field, H1, Loader, Pill, Screen, Sub, T, TriagePill, colors, fmtDateTime, naira, timeAgo } from '../ui';
import { Attachment, TicketStatus } from './support';

type Metric = { current: number | null; previous: number | null; change: number | null; changePct: number | null };
const fmtSecs = (v: number | null) => (v === null ? '—' : v < 60 ? `${Math.round(v)}s` : v < 3600 ? `${Math.floor(v / 60)}m ${Math.round(v % 60)}s` : `${(v / 3600).toFixed(1)}h`);
const pctF = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}%`);
const nairaF = (k: number | null) => (k === null ? '—' : naira(k));

/** Headline number plus its change against the previous period (arrow and words, not colour alone). */
function DeltaStat({ label, m, format = (v) => (v === null ? '—' : v.toLocaleString('en-NG')), goodWhen = 'up' }: { label: string; m: Metric; format?: (v: number | null) => string; goodWhen?: 'up' | 'down' | 'neither' }) {
  const ch = m.change;
  const good = ch === null || ch === 0 || goodWhen === 'neither' ? null : (ch > 0) === (goodWhen === 'up');
  const pct = m.changePct === null ? null : `${m.changePct > 0 ? '+' : ''}${m.changePct.toFixed(1)}%`;
  return (
    <Card style={{ flexBasis: '47%', flexGrow: 1 }}>
      <T size={12} color={colors.muted}>{label}</T>
      <T weight="bold" size={24}>{format(m.current)}</T>
      <T size={11} color={good === null ? colors.muted : good ? '#006300' : colors.red}>{ch === null ? 'No comparison' : `${ch > 0 ? '▲' : ch < 0 ? '▼' : '■'} ${pct ?? format(ch)} vs ${format(m.previous)}`}</T>
    </Card>
  );
}

const SLA_TONE = { ok: ['green', 'on time'], due_soon: ['orange', 'due soon'], breached: ['red', 'overdue'] } as const;
type Period = 'last_7' | 'last_30' | 'last_90';

export function AdminHome() {
  const [period, setPeriod] = useState<Period>('last_30');
  const range = { period, compare: 'previous_period' as const, groupBy: 'auto' as const };
  const ov = useAnalytics('overview', range);
  const ops = useAnalytics('operations', range, true, 60_000);
  const att = useAttention();
  const a = att.data;
  const support = a ? a.support.urgentOpen + a.support.overdue + a.support.unassigned : 0;
  return (
    <Screen>
      <H1>Platform overview</H1>
      <Sub>Aggregated figures only. Clinical records aren’t accessible from the admin console. Full analytics and exports are on the web console.</Sub>
      {a && (a.overdueCases.length > 0 || a.hospitalsToVerify.length > 0 || a.doctorsToVerify.length > 0 || support > 0) && (
        <Card style={{ marginTop: 4, backgroundColor: a.overdueCases.length ? colors.redBg : colors.surface }}>
          <T weight="bold">Needs attention</T>
          {a.overdueCases.length > 0 && <T size={13} color={colors.red}>⚠ {a.overdueCases.length} patient(s) waiting past their triage target</T>}
          {support > 0 && (
            <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/desk')} style={{ paddingVertical: 6 }}>
              <T size={13}>Support: {[a.support.overdue && `${a.support.overdue} overdue`, a.support.urgentOpen && `${a.support.urgentOpen} urgent`, a.support.unassigned && `${a.support.unassigned} unassigned`].filter(Boolean).join(' · ')} ›</T>
            </Pressable>
          )}
          {[...a.hospitalsToVerify.map((h) => ({ id: h.id, name: h.name, kind: 'Hospital', state: h.state, age: h.ageHours })), ...a.doctorsToVerify.map((d) => ({ id: d.id, name: d.name, kind: 'Licence', state: d.state, age: d.ageHours }))].slice(0, 8).map((x) => (
            <Pressable accessibilityRole="button" key={x.id} onPress={() => router.push('/(tabs)/verify')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, gap: 8 }}>
              <T size={13} style={{ flex: 1 }} numberOfLines={1}>{x.kind}: {x.name}</T>
              <T size={11} color={colors.muted}>{x.age < 48 ? `${x.age}h` : `${Math.round(x.age / 24)}d`}</T>
              <Pill label={SLA_TONE[x.state][1]} tone={SLA_TONE[x.state][0]} />
            </Pressable>
          ))}
          {a.failedPaymentsLast7Days > 0 && <T size={13} color={colors.muted}>{a.failedPaymentsLast7Days} failed payment(s) in the last 7 days</T>}
        </Card>
      )}
      <Chips value={period} onChange={setPeriod} items={[{ value: 'last_7', label: '7 days' }, { value: 'last_30', label: '30 days' }, { value: 'last_90', label: '90 days' }]} />
      {ov.isLoading ? <Loader /> : ov.error ? <ErrorText error={ov.error} /> : ov.data && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <DeltaStat label="Consultations" m={ov.data.kpis.consultations} />
          <DeltaStat label="Emergencies" m={ov.data.kpis.emergencies} goodWhen="neither" />
          <DeltaStat label="Reached a doctor" m={ov.data.kpis.reachedDoctorPct} format={pctF} />
          <DeltaStat label="Fees collected" m={ov.data.kpis.revenueKobo} format={nairaF} />
          <DeltaStat label="New patients" m={ov.data.kpis.newPatients} />
          <DeltaStat label="Active patients" m={ov.data.kpis.activePatients} />
        </View>
      )}
      {ops.data && (
        <>
          <SectionTitle>Response times</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <DeltaStat label="Median time to a doctor" m={ops.data.overall.timeToAccept.p50} format={fmtSecs} goodWhen="down" />
            <DeltaStat label="Within triage target" m={ops.data.overall.slaMetPct} format={pctF} />
          </View>
          <T size={13} color={colors.muted} style={{ marginTop: 8 }}>Now: {ops.data.live.waiting.reduce((s, w) => s + w.waiting, 0)} waiting · {ops.data.live.doctorsOnDuty} of {ops.data.live.verifiedDoctors} doctors on duty</T>
        </>
      )}
      <SectionTitle>More</SectionTitle>
      <Row label="Support performance" onPress={() => router.push('/desk/metrics')} />
      <Row label="Audit trail" onPress={() => router.push('/(tabs)/audit')} />
      <Row label="Notifications" onPress={() => router.push('/(tabs)/notifications')} />
    </Screen>
  );
}

// ─── Verification ──────────────────────────────────────────────────────────

export function AdminVerify() {
  const [status, setStatus] = useState<'PENDING' | 'VERIFIED' | 'REJECTED'>('PENDING');
  const hospitals = useAdminHospitals(status);
  const doctors = usePendingDoctors();
  const h = useVerifyHospital({ onError: errAlert });
  const d = useVerifyDoctorLicence({ onError: errAlert });
  const [closing, setClosing] = useState<{ id: string; name: string } | null>(null);
  return (
    <Screen>
      <H1>Verification</H1>
      <SectionTitle style={{ marginTop: 4 }}>Hospitals</SectionTitle>
      <Chips value={status} onChange={setStatus} items={[{ value: 'PENDING', label: 'Pending' }, { value: 'VERIFIED', label: 'Verified' }, { value: 'REJECTED', label: 'Rejected' }]} />
      {hospitals.isLoading ? <Loader /> : !hospitals.data?.length ? <Empty text="Nothing here." /> : hospitals.data.map((x) => (
        <Card key={x.id} style={{ marginBottom: 8 }}>
          <T weight="bold">{x.name}</T><T size={13} color={colors.muted}>Reg. {x.registrationNumber} · {x.state ?? '—'} · {x.documentIds.length} document(s)</T>
          {x.verificationStatus === 'PENDING' && <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button title="Approve" onPress={() => h.mutate({ id: x.id, decision: 'VERIFIED' })} /><Button title="Reject" variant="secondary" onPress={() => h.mutate({ id: x.id, decision: 'REJECTED' })} /></View>}
          {x.verificationStatus === 'VERIFIED' && <Button title="Close hospital…" variant="ghost" style={{ alignSelf: 'flex-start' }} onPress={() => setClosing({ id: x.id, name: x.name })} />}
        </Card>
      ))}
      <SectionTitle>Doctor licences</SectionTitle>
      {!doctors.data?.length ? <Empty text="None pending." /> : doctors.data.map((x) => (
        <Card key={x.userId} style={{ marginBottom: 8 }}><T weight="bold">Dr {x.firstName} {x.lastName}</T><T size={13} color={colors.muted}>MDCN {x.mdcnLicenseNumber} · {x.hospitals.join(', ') || 'no hospital'}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}><Button title="Verified with MDCN" onPress={() => d.mutate({ id: x.userId, decision: 'VERIFIED' })} /><Button title="Reject" variant="secondary" onPress={() => d.mutate({ id: x.userId, decision: 'REJECTED' })} /></View></Card>
      ))}
      {closing && <AdminCloseHospital hospital={closing} onClose={() => setClosing(null)} />}
    </Screen>
  );
}

function AdminCloseHospital({ hospital, onClose }: { hospital: { id: string; name: string }; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const m = useCloseHospitalAsAdmin({ onSuccess: () => { Alert.alert('', `${hospital.name} closed — recorded in the audit log`); onClose(); }, onError: errAlert });
  return (
    <Sheet visible onClose={onClose} title={`Close ${hospital.name}`}>
      <Consequences items={['All its doctors lose access through it; doctors with other hospitals keep those.', 'Open consultations go back to the queue. Patient consents to this hospital end.', 'Administrator accounts with no other hospital are closed, and everyone affected is emailed.']} />
      <Field label="Reason (recorded and sent to the hospital)" value={reason} onChangeText={setReason} multiline />
      <Field label={`Type the hospital name to confirm: ${hospital.name}`} value={typed} onChangeText={setTyped} />
      <Button title="Close hospital" variant="danger" disabled={reason.trim().length < 3 || typed.trim().toLowerCase() !== hospital.name.trim().toLowerCase()} loading={m.isPending} onPress={() => m.mutate({ id: hospital.id, reason: reason.trim() })} />
    </Sheet>
  );
}

// ─── Users ─────────────────────────────────────────────────────────────────

const ACTION_TITLE: Record<UserAction, string> = { SUSPENDED: 'Suspend account', ACTIVE: 'Reactivate account', MFA: 'Reset two-step verification', DELETE: 'Delete account', PROMOTE: 'Make administrator', DEMOTE: 'Remove administrator' };

/** Shows only actions the API allows: the super admin is protected; only the super admin manages admins. */
export function AdminUsers() {
  const me = useMe();
  const isSuper = me.role === 'SUPER_ADMIN';
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<{ id: string; email: string; action: UserAction } | null>(null);
  const [reason, setReason] = useState('');
  const [closeHospitals, setCloseHospitals] = useState(false);
  const users = useAdminUsers({ page: 1, pageSize: 50, q: useDebounced(q.trim(), 300) || undefined });
  const act = useUserAction({ onSuccess: () => { setTarget(null); setReason(''); setCloseHospitals(false); Alert.alert('', 'Done — recorded in the audit log'); }, onError: errAlert });
  const link = (label: string, onPress: () => void, color: string = colors.ink) => <Pressable accessibilityRole="button" key={label} onPress={onPress} style={{ paddingVertical: 4 }}><T size={13} color={color}>{label}</T></Pressable>;
  return (
    <Screen>
      <H1>Users</H1>
      {isSuper && <Sub>You are the super admin: you can promote users to administrator.</Sub>}
      <Field label="Search" value={q} onChangeText={setQ} autoCapitalize="none" />
      {users.isLoading ? <Loader /> : users.data?.items.map((u) => {
        const protectedRow = u.id === me.id || u.role === 'SUPER_ADMIN' || (u.role === 'ADMIN' && !isSuper) || u.status === 'DEACTIVATED';
        const open = (action: UserAction) => setTarget({ id: u.id, email: u.email ?? `${u.firstName} ${u.lastName}`, action });
        return (
          <View key={u.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
            <T weight="bold" size={14}>{u.firstName} {u.lastName}{u.id === me.id ? ' (you)' : ''}</T>
            <T size={12} color={colors.muted}>{u.email} · {u.role.replace('_', ' ').toLowerCase()} · {u.status.toLowerCase()} · two-step {u.mfaEnabled ? 'on' : 'off'}</T>
            {protectedRow ? <T size={12} color={colors.muted}>{u.role === 'SUPER_ADMIN' ? 'Protected' : u.role === 'ADMIN' && u.id !== me.id ? 'Super admin only' : ''}</T> : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {isSuper && u.role !== 'ADMIN' && u.status === 'ACTIVE' && link('Make admin', () => open('PROMOTE'))}
                {isSuper && u.role === 'ADMIN' && link('Remove admin', () => open('DEMOTE'))}
                {u.status === 'ACTIVE' && link('Suspend', () => open('SUSPENDED'), colors.red)}
                {u.status === 'SUSPENDED' && link('Reactivate', () => open('ACTIVE'))}
                {u.mfaEnabled && link('Reset two-step', () => open('MFA'))}
                {link('Delete', () => open('DELETE'), colors.red)}
              </View>
            )}
          </View>
        );
      })}
      <Sheet visible={!!target} onClose={() => setTarget(null)} title={target ? ACTION_TITLE[target.action] : ''}>
        <T size={13} color={colors.muted} style={{ marginBottom: 12 }}>{target?.email}</T>
        {target?.action === 'DELETE' && (
          <>
            <Consequences items={['Personal details are erased and the user is signed out everywhere.', 'A doctor’s open consultations go back to the queue.', 'Clinical records are kept as the law requires.']} />
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12 }}><Switch value={closeHospitals} onValueChange={setCloseHospitals} accessibilityLabel="Also close hospitals where they are the only administrator" /><T size={13} style={{ flex: 1 }}>If they’re a hospital’s only administrator, also close that hospital.</T></View>
          </>
        )}
        <Field label="Reason (recorded in the audit log)" value={reason} onChangeText={setReason} multiline />
        <Button title="Confirm" variant={target?.action === 'DELETE' || target?.action === 'SUSPENDED' ? 'danger' : 'primary'} disabled={reason.trim().length < 3} loading={act.isPending} onPress={() => target && act.mutate({ id: target.id, action: target.action, reason, closeHospitals })} />
        <Button title="Cancel" variant="ghost" onPress={() => setTarget(null)} />
      </Sheet>
    </Screen>
  );
}

// ─── Audit trail ───────────────────────────────────────────────────────────

export function AdminAudit() {
  const [who, setWho] = useState('');
  const [patient, setPatient] = useState('');
  const [clinicalOnly, setClinicalOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const verify = useAuditIntegrity(true);
  const query = { page: 1, pageSize: 50, actor: useDebounced(who.trim(), 400) || undefined, patient: useDebounced(patient.trim(), 400) || undefined, clinicalOnly: clinicalOnly || undefined };
  const list = useQuery({ queryKey: keys.audit('platform', query), queryFn: () => adminService.audit(query) });
  const ok = verify.data?.ok;
  return (
    <Screen>
      <H1>Audit trail</H1>
      <Sub>Every sign-in, record view and change. Entries can’t be edited, and viewing this screen is recorded.</Sub>
      <Card style={{ marginBottom: 14, backgroundColor: ok === false ? colors.redBg : '#ecfdf3' }} onPress={() => void verify.refetch()}>
        <T weight="bold" color={ok === false ? colors.red : '#067647'}>{verify.isLoading ? 'Verifying…' : ok ? 'Chain intact' : ok === false ? 'Tampering detected' : 'Could not verify'}</T>
        <T size={13} color={colors.muted}>{ok ? `${verify.data!.checked} entries verified — none edited, inserted or removed.` : ok === false ? `At entry #${verify.data!.firstBrokenId}: ${verify.data!.problem}` : ''} Tap to re-check.</T>
      </Card>
      <Field label="Who" value={who} onChangeText={setWho} autoCapitalize="none" placeholder="Name or email" />
      <Field label="Patient" value={patient} onChangeText={setPatient} autoCapitalize="none" placeholder="Name or email" />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}><T size={14}>Health data only</T><Switch value={clinicalOnly} onValueChange={setClinicalOnly} accessibilityLabel="Health data only" /></View>
      {list.isLoading ? <Loader /> : list.error ? <ErrorText error={list.error} /> : !list.data?.items.length ? <Empty text="No entries." /> : (
        <>
          <T size={12} color={colors.muted}>{list.data.total} entries · newest first</T>
          {list.data.items.map((r) => (
            <Pressable accessibilityRole="button" key={r.id} onPress={() => setOpenId(openId === r.id ? null : r.id)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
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

// ─── Support desk ──────────────────────────────────────────────────────────

type Priority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
type Status = 'OPEN' | 'IN_PROGRESS' | 'WAITING_ON_USER' | 'RESOLVED' | 'CLOSED';
const PRIORITY_TONE: Record<Priority, 'red' | 'orange' | 'gray'> = { URGENT: 'red', HIGH: 'orange', NORMAL: 'gray', LOW: 'gray' };
const VIEWS = { mine: 'Mine', unassigned: 'Unassigned', open: 'All open', urgent: 'Urgent', breached: 'Overdue', waiting: 'Waiting', resolved: 'Resolved', all: 'All' } as const;
type View_ = keyof typeof VIEWS;
const STATUSES: { value: Status; label: string }[] = [{ value: 'OPEN', label: 'Open' }, { value: 'IN_PROGRESS', label: 'In progress' }, { value: 'WAITING_ON_USER', label: 'Waiting on requester' }, { value: 'RESOLVED', label: 'Resolved' }, { value: 'CLOSED', label: 'Closed' }];

function Sla({ sla }: { sla: { state: 'ok' | 'due_soon' | 'breached' | 'paused' | 'done'; phase: 'first_response' | 'resolution' | null } }) {
  if (sla.state === 'done') return null;
  if (sla.state === 'paused') return <Pill label="paused" />;
  const what = sla.phase === 'first_response' ? 'reply' : 'resolve';
  return <Pill label={sla.state === 'breached' ? `${what} overdue` : sla.state === 'due_soon' ? `${what} due soon` : 'on time'} tone={sla.state === 'breached' ? 'red' : sla.state === 'due_soon' ? 'orange' : 'green'} />;
}

export function SupportQueue() {
  const me = useMe();
  const [view, setView] = useState<View_>('open');
  const [q, setQ] = useState('');
  const query: DeskQuery = { view, q: useDebounced(q.trim(), 400) || undefined, sort: 'priority', page: 1, pageSize: 50 };
  const queue = useDeskQueue(query);
  const counts = queue.data?.counts;
  return (
    <Screen>
      <H1>Support desk</H1>
      <Sub>Requests ordered by urgency and response target.</Sub>
      <Chips value={view} onChange={setView} items={(Object.keys(VIEWS) as View_[]).map((v) => ({ value: v, label: `${VIEWS[v]}${counts ? ` ${counts[v]}` : ''}` }))} />
      <Field label="Search" placeholder="Reference, subject, name or email" value={q} onChangeText={setQ} autoCapitalize="none" />
      {queue.isLoading ? <Loader /> : queue.error ? <ErrorText error={queue.error} /> : !queue.data?.items.length ? <Empty text="Nothing in this view." /> : queue.data.items.map((t) => (
        <Pressable accessibilityRole="button" key={t.id} onPress={() => router.push(`/desk/${t.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 2 }}>
            <T size={11} color={colors.muted}>{t.reference}</T>
            <Pill label={t.priority.toLowerCase()} tone={PRIORITY_TONE[t.priority]} />
            <TicketStatus status={t.status} staff />
            <Sla sla={t.sla} />
          </View>
          <T weight={t.waitingOnUs ? 'bold' : 'regular'} numberOfLines={1}>{t.subject}</T>
          <T size={12} color={colors.muted}>{t.requester.name} · {t.assignee ? (t.assignee.id === me.id ? 'assigned to me' : t.assignee.name) : 'unassigned'} · {timeAgo(t.lastMessageAt)}</T>
        </Pressable>
      ))}
      <T size={12} color={colors.muted} style={{ marginTop: 14 }}>Bulk actions, saved-reply management and the help-centre editor are on the web console.</T>
    </Screen>
  );
}

export function DeskTicket() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const info = useSupportInfo();
  const agents = useDeskAgents();
  const q = useDeskTicket(id);
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [body, setBody] = useState('');
  const [cannedId, setCannedId] = useState<string | undefined>();
  const [then, setThen] = useState<Status>('WAITING_ON_USER');
  const [picking, setPicking] = useState<'canned' | 'assignee' | 'status' | 'priority' | null>(null);
  const update = useDeskUpdate(id, { onSuccess: () => setPicking(null), onError: errAlert });
  const reply = useDeskReply(id, { onSuccess: () => { setBody(''); setCannedId(undefined); Alert.alert('', 'Reply sent'); }, onError: errAlert });
  const note = useDeskNote(id, { onSuccess: () => setBody(''), onError: errAlert });
  const canned = useCannedReplies(q.data ? { category: q.data.category } : {});
  const render = useRenderCanned(id, { onSuccess: (r) => { setBody((cur) => (cur.trim() ? `${cur}\n\n${r.body}` : r.body)); setCannedId(r.id); setPicking(null); }, onError: errAlert });
  if (q.isLoading) return <Loader />;
  if (!q.data) return <Screen><BackLink /><ErrorText error={q.error ?? new Error('Not found')} /></Screen>;
  const t = q.data;
  const closed = t.status === 'CLOSED' || !!t.mergedIntoId;
  const timeline = [...t.messages.map((m) => ({ at: m.createdAt, m, n: null })), ...t.notes.map((n) => ({ at: n.createdAt, m: null, n }))].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <Screen>
      <BackLink label="Queue" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <T size={12} color={colors.muted}>{t.reference}</T><TicketStatus status={t.status} staff /><Pill label={t.priority.toLowerCase()} tone={PRIORITY_TONE[t.priority]} /><Sla sla={t.sla} />
      </View>
      <H1>{t.subject}</H1>
      <T size={12} color={colors.muted} style={{ marginBottom: 10 }}>{info.data?.categories.find((c) => c.key === t.category)?.label} · opened {fmtDateTime(t.createdAt)}{t.escalationReason ? ` · ${t.escalationReason}` : ''}</T>

      <Card style={{ marginBottom: 12 }}>
        <T weight="bold">{t.requester.name}</T>
        <T size={12} color={colors.muted}>{t.requester.email ?? 'no email'}{t.contactPhone ? ` · ${t.contactPhone}` : ''} · {t.requester.role?.toLowerCase() ?? 'contact form'}</T>
        {t.requesterAccount && <T size={12} color={colors.muted}>Account {t.requesterAccount.status.toLowerCase()} · two-step {t.requesterAccount.mfaEnabled ? 'on' : 'off'}{t.requesterAccount.hospitals.length ? ` · ${t.requesterAccount.hospitals.join(', ')}` : ''}</T>}
        {t.context.encounter && <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 6 }}><T size={12}>Consultation: {t.context.encounter.title} · {t.context.encounter.status.toLowerCase().replace(/_/g, ' ')}</T><TriagePill level={t.context.encounter.triageLevel as never} /></View>}
        {t.context.payment && <T size={12} style={{ marginTop: 4 }}>Payment {naira(t.context.payment.amountKobo)} · {t.context.payment.status.toLowerCase()} · {t.context.payment.reference}</T>}
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <Button title={`Assignee: ${t.assignee ? (t.assignee.id === me.id ? 'me' : t.assignee.name) : 'none'}`} variant="secondary" disabled={closed} onPress={() => setPicking('assignee')} />
        <Button title="Status" variant="secondary" disabled={!!t.mergedIntoId} onPress={() => setPicking('status')} />
        <Button title="Priority" variant="secondary" disabled={closed} onPress={() => setPicking('priority')} />
        {!t.assignee && !closed && <Button title="Take it" onPress={() => update.mutate({ assignedToId: me.id })} />}
      </View>

      {timeline.map((x) => x.n ? (
        <View key={`n${x.n.id}`} style={{ backgroundColor: '#fffaeb', borderColor: '#fedf89', borderWidth: 1, borderRadius: 12, padding: 10, marginVertical: 5 }}>
          <T size={11} color="#93370d">🔒 Internal note · {x.n.author} · {fmtDateTime(x.n.createdAt)}</T>
          <T size={14}>{x.n.body}</T>
        </View>
      ) : x.m!.authorType === 'SYSTEM' ? (
        <T key={x.m!.id} size={12} color={colors.muted} style={{ textAlign: 'center', marginVertical: 5 }}>{x.m!.body}</T>
      ) : (
        <View key={x.m!.id} style={{ alignItems: x.m!.authorType === 'STAFF' ? 'flex-end' : 'flex-start', marginVertical: 5 }}>
          <View style={{ maxWidth: '90%', backgroundColor: x.m!.authorType === 'STAFF' ? colors.ink : colors.surface, padding: 12, borderRadius: 14 }}>
            <T size={11} color={x.m!.authorType === 'STAFF' ? '#cfcfcf' : colors.muted}>{x.m!.authorName} · {fmtDateTime(x.m!.createdAt)}</T>
            {x.m!.authorType === 'STAFF' ? <Markdown text={x.m!.body} size={14} color={colors.white} /> : <T size={14}>{x.m!.body}</T>}
            {x.m!.attachments.map((a) => <Attachment key={a.id} a={a} />)}
          </View>
        </View>
      ))}

      {!closed && (
        <Card style={{ marginTop: 12 }}>
          <Chips value={mode} onChange={setMode} items={[{ value: 'reply', label: 'Reply to requester' }, { value: 'note', label: 'Internal note' }]} />
          {mode === 'reply' && <Pressable accessibilityRole="button" onPress={() => setPicking('canned')} style={{ marginBottom: 8 }}><T size={13} style={{ textDecorationLine: 'underline' }}>Insert saved reply…</T></Pressable>}
          <Field label="" value={body} onChangeText={setBody} multiline placeholder={mode === 'reply' ? 'Write a reply. **bold** and lists work.' : 'Only administrators see notes.'} />
          {mode === 'reply' ? (
            <>
              <T size={12} color={colors.muted}>Then set status:</T>
              <Chips value={then} onChange={setThen} items={STATUSES.filter((s) => s.value !== 'OPEN' && s.value !== 'CLOSED')} />
              <Button title="Send reply" disabled={!body.trim()} loading={reply.isPending} onPress={() => reply.mutate({ body: body.trim(), status: then, cannedReplyId: cannedId })} />
            </>
          ) : <Button title="Add note" disabled={!body.trim()} loading={note.isPending} onPress={() => note.mutate(body.trim())} />}
        </Card>
      )}
      {t.csatRating !== null && <T size={13} style={{ marginTop: 12 }}>Rated {t.csatRating}/5{t.csatComment ? ` — “${t.csatComment}”` : ''}</T>}

      <Sheet visible={picking === 'canned'} onClose={() => setPicking(null)} title="Saved replies">
        {canned.isLoading ? <Loader /> : !canned.data?.items.length ? <Empty text="No saved replies for this topic." /> : canned.data.items.map((c) => <Row key={c.id} label={c.title} value={`${c.useCount}×`} onPress={() => render.mutate(c.id)} />)}
      </Sheet>
      <Sheet visible={picking === 'assignee'} onClose={() => setPicking(null)} title="Assign to">
        <Row label="Unassigned" onPress={() => update.mutate({ assignedToId: null })} />
        {agents.data?.map((a) => <Row key={a.id} label={a.id === me.id ? 'Me' : a.name} value={`${a.open} open`} onPress={() => update.mutate({ assignedToId: a.id })} />)}
      </Sheet>
      <Sheet visible={picking === 'status'} onClose={() => setPicking(null)} title="Status">
        {STATUSES.map((s) => <Row key={s.value} label={s.label} value={t.status === s.value ? 'current' : undefined} onPress={() => update.mutate({ status: s.value })} />)}
      </Sheet>
      <Sheet visible={picking === 'priority'} onClose={() => setPicking(null)} title="Priority">
        {(['URGENT', 'HIGH', 'NORMAL', 'LOW'] as const).map((p) => <Row key={p} label={p.toLowerCase()} value={t.priority === p ? 'current' : undefined} onPress={() => update.mutate({ priority: p })} />)}
      </Sheet>
    </Screen>
  );
}

export function SupportMetricsScreen() {
  const [period, setPeriod] = useState<Period>('last_30');
  const r = useDeskMetrics({ period, compare: 'previous_period', groupBy: 'auto' });
  const hrs = (v: number | null) => (v === null ? '—' : v < 1 ? `${Math.round(v * 60)} min` : `${v.toFixed(1)} h`);
  return (
    <Screen>
      <BackLink />
      <H1>Support performance</H1>
      <Sub>Response targets pause while a request waits on the requester. Full charts are on the web console.</Sub>
      <Chips value={period} onChange={setPeriod} items={[{ value: 'last_7', label: '7 days' }, { value: 'last_30', label: '30 days' }, { value: 'last_90', label: '90 days' }]} />
      {r.isLoading ? <Loader /> : r.error ? <ErrorText error={r.error} /> : r.data && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <DeltaStat label="Opened" m={r.data.totals.opened} goodWhen="neither" />
            <DeltaStat label="Resolved" m={r.data.totals.resolved} />
            <DeltaStat label="Missed a target" m={r.data.totals.slaBreachedPct} format={pctF} goodWhen="down" />
            <DeltaStat label="Reopened" m={r.data.totals.reopenRatePct} format={pctF} goodWhen="down" />
            <DeltaStat label="Satisfaction (1–5)" m={r.data.totals.csatAverage} format={(v) => (v === null ? '—' : v.toFixed(1))} />
            <DeltaStat label="Ratings" m={r.data.totals.csatResponses} />
          </View>
          <Card style={{ marginTop: 12 }}>
            <T size={14}>First reply: median <T size={14} weight="bold">{hrs(r.data.firstResponseHours.p50)}</T>, 90% within {hrs(r.data.firstResponseHours.p90)}</T>
            <T size={14}>Resolution: median <T size={14} weight="bold">{hrs(r.data.resolutionHours.p50)}</T>, 90% within {hrs(r.data.resolutionHours.p90)}</T>
            <T size={13} color={colors.muted} style={{ marginTop: 6 }}>Backlog now: {r.data.backlog.open} open · {r.data.backlog.urgent} urgent · {r.data.backlog.waitingOnRequester} waiting on requester</T>
          </Card>
          <SectionTitle>By team member</SectionTitle>
          {!r.data.byAgent.length ? <Empty text="Nothing in this period." /> : r.data.byAgent.map((g) => <Row key={g.key} label={g.name} value={`${g.resolved} resolved · ${g.breached} late${g.csatAverage !== null ? ` · ★${g.csatAverage.toFixed(1)}` : ''}`} />)}
          <SectionTitle>By topic</SectionTitle>
          {r.data.byCategory.map((g) => <Row key={g.key} label={g.label} value={`${g.opened} opened · ${g.breached} late`} />)}
        </>
      )}
    </Screen>
  );
}
