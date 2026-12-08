import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useAuth, useMe } from '../auth/AuthContext';
import { useCancelInvite, useCloseHospital, useHospital, useHospitalDashboard, useHospitalEncounters, useHospitalPatients, useInvite, useInvites, useMembers, useRevokeMember, useUpdateHospital, useVerifyDoctor } from '../hooks/hospital';
import { useMfaStatus } from '../hooks/account';
import { Chips, Consequences, EncounterRow, SectionTitle, Sheet, errAlert, useDebounced } from '../components/common';
import { ReauthFields, reauthReady, useReauth } from '../components/security';
import { Button, Card, Empty, ErrorText, Field, H1, Loader, Pill, Screen, Sub, T, colors, fmtDateTime, timeAgo } from '../ui';

/** The hospital account manages the hospital it administers. */
export function useHospitalId() {
  const me = useMe();
  return me.memberships.find((m) => m.role === 'ADMIN')?.hospitalId ?? me.memberships[0]?.hospitalId ?? '';
}

function Stat({ label, value, alert }: { label: string; value: number | string; alert?: boolean }) {
  return <Card style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: alert ? colors.redBg : colors.surface }}><T size={12} color={colors.muted}>{label}</T><T weight="bold" size={26}>{value}</T></Card>;
}

export function HospitalHome() {
  const me = useMe();
  const hospitalId = useHospitalId();
  const m = me.memberships.find((x) => x.hospitalId === hospitalId);
  const d = useHospitalDashboard(hospitalId);
  const recent = useHospitalEncounters(hospitalId, { page: 1, pageSize: 5 });
  if (!hospitalId) return <Screen><Empty text="You are not a member of a hospital." /></Screen>;
  return (
    <Screen>
      <H1>{m?.hospitalName ?? 'Hospital'}</H1>
      <Sub>{m?.hospitalVerified ? 'Live overview' : 'Awaiting SmartDoc verification (usually within 48 hours). You can invite doctors once it is verified.'}</Sub>
      {d.isLoading ? <Loader /> : d.error ? <ErrorText error={d.error} /> : d.data && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Stat label="Emergency (active)" value={d.data.activeByTriage.RED} alert={d.data.activeByTriage.RED > 0} />
          <Stat label="Very urgent" value={d.data.activeByTriage.ORANGE} />
          <Stat label="Waiting for doctor" value={d.data.waitingForDoctor} />
          <Stat label="Past response time" value={d.data.slaBreaches} alert={d.data.slaBreaches > 0} />
          <Stat label="Doctors on duty" value={`${d.data.doctorsOnDuty}/${d.data.doctorsTotal}`} />
          <Stat label="Licence checks pending" value={d.data.doctorsPendingVerification} alert={d.data.doctorsPendingVerification > 0} />
          <Stat label="Consenting patients" value={d.data.consentedPatients} />
          <Stat label="Appointments today" value={d.data.appointmentsToday} />
        </View>
      )}
      <SectionTitle>Recent cases</SectionTitle>
      {!recent.data?.length ? <Empty text="No cases yet." /> : recent.data.map((e) => <EncounterRow key={e.id} e={e} asDoctor />)}
    </Screen>
  );
}

export function HospitalCases() {
  const hospitalId = useHospitalId();
  const [status, setStatus] = useState<'' | 'AWAITING_DOCTOR' | 'WITH_DOCTOR' | 'CLOSED'>('');
  const q = useHospitalEncounters(hospitalId, { page: 1, pageSize: 100, status: status || undefined });
  return (
    <Screen>
      <H1>Cases</H1>
      <Sub>Routed to your hospital, for consenting patients.</Sub>
      <Chips value={status} onChange={setStatus} items={[{ value: '', label: 'All' }, { value: 'AWAITING_DOCTOR', label: 'Waiting' }, { value: 'WITH_DOCTOR', label: 'With doctor' }, { value: 'CLOSED', label: 'Closed' }]} />
      {q.isLoading ? <Loader /> : !q.data?.length ? <Empty text="No cases." /> : q.data.map((e) => <EncounterRow key={e.id} e={e} asDoctor />)}
    </Screen>
  );
}

export function HospitalPatients() {
  const hospitalId = useHospitalId();
  const [search, setSearch] = useState('');
  const q = useHospitalPatients(hospitalId, useDebounced(search.trim(), 300));
  return (
    <Screen>
      <H1>Patients</H1>
      <Sub>Patients who have given your hospital access to their records.</Sub>
      <Field label="Search" value={search} onChangeText={setSearch} />
      {q.isLoading ? <Loader /> : !q.data?.length ? <Empty text="No patients have granted access yet." /> : q.data.map((p) => (
        <Pressable accessibilityRole="button" key={p.id} disabled={p.scope !== 'FULL_RECORD'} onPress={() => router.push(`/patient/${p.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}>
          <T weight="bold">{p.firstName} {p.lastName}</T><T size={13} color={colors.muted}>{p.scope === 'FULL_RECORD' ? 'Full record' : 'Consultations only'}{p.lastEncounterAt ? ` · ${timeAgo(p.lastEncounterAt)}` : ''}</T>
        </Pressable>
      ))}
    </Screen>
  );
}

type Member = NonNullable<ReturnType<typeof useMembers>['data']>[number];
const ENDED_BY: Record<string, string> = { HOSPITAL: 'Access removed by the hospital', DOCTOR: 'Resigned', ADMIN: 'Removed by SmartDoc' };

/** Doctors and administrators: who has access through this hospital, invitations, removal. */
export function HospitalDoctors() {
  const hospitalId = useHospitalId();
  const me = useMe();
  const verified = !!me.memberships.find((m) => m.hospitalId === hospitalId)?.hospitalVerified;
  const [tab, setTab] = useState<'doctors' | 'former' | 'admins' | 'invite' | 'settings'>('doctors');
  const members = useMembers(hospitalId);
  const invites = useInvites(hospitalId);
  const verify = useVerifyDoctor(hospitalId, { onError: errAlert });
  const cancel = useCancelInvite(hospitalId, { onError: errAlert });
  const [removing, setRemoving] = useState<Member | null>(null);
  const all = members.data ?? [];
  const doctors = all.filter((m) => m.role === 'DOCTOR' && m.active);
  const former = all.filter((m) => !m.active);
  const admins = all.filter((m) => m.role === 'ADMIN' && m.active);
  return (
    <Screen>
      <H1>Doctors</H1>
      <Sub>Doctors join SmartDoc when you invite them. A doctor can work with several hospitals; removing one here only ends access through yours.</Sub>
      <Chips value={tab} onChange={setTab} items={[{ value: 'doctors', label: `Doctors (${doctors.length})` }, { value: 'former', label: `Former (${former.length})` }, { value: 'admins', label: 'Administrators' }, { value: 'invite', label: 'Invite' }, { value: 'settings', label: 'Settings' }]} />
      {members.isLoading ? <Loader /> : members.error ? <ErrorText error={members.error} /> : (
        <>
          {tab === 'doctors' && (!doctors.length ? <Empty text="No doctors yet. Invite your first doctor." /> : doctors.map((m) => (
            <View key={m.userId} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line }}>
              <T weight="bold">Dr {m.firstName} {m.lastName}</T>
              <T size={13} color={colors.muted}>{m.email}{m.doctor?.specialty ? ` · ${m.doctor.specialty}` : ''}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4, alignItems: 'center' }}>
                {m.doctor && <Pill label={`licence ${m.doctor.verificationStatus.toLowerCase()}`} tone={m.doctor.verificationStatus === 'VERIFIED' ? 'green' : m.doctor.verificationStatus === 'REJECTED' ? 'red' : 'orange'} />}
                <Pill label={m.doctor?.onDuty ? 'on duty' : 'off duty'} tone={m.doctor?.onDuty ? 'green' : 'gray'} />
                {m.openConsultations > 0 && <T size={12} color={colors.muted}>{m.openConsultations} open case(s)</T>}
              </View>
              <T size={12} color={colors.muted}>MDCN {m.doctor?.mdcnLicenseNumber} · joined {fmtDateTime(m.joinedAt)}</T>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                {m.doctor?.verificationStatus === 'PENDING' && <><Button title="Verify licence" onPress={() => verify.mutate({ userId: m.userId, decision: 'VERIFIED' })} /><Button title="Reject" variant="secondary" onPress={() => verify.mutate({ userId: m.userId, decision: 'REJECTED' })} /></>}
                <Button title="Remove access" variant="ghost" onPress={() => setRemoving(m)} />
              </View>
            </View>
          )))}
          {tab === 'former' && (!former.length ? <Empty text="No former doctors or administrators." /> : (
            <>
              {former.map((m) => (
                <Card key={m.userId} style={{ marginBottom: 8 }}>
                  <T weight="bold">{m.role === 'DOCTOR' ? 'Dr ' : ''}{m.firstName} {m.lastName}</T>
                  <T size={13} color={colors.muted}>{ENDED_BY[m.endedBy ?? ''] ?? 'Ended'}{m.endedAt ? ` · ${fmtDateTime(m.endedAt)}` : ''}</T>
                  {m.endReason && <T size={13}>Reason: {m.endReason}</T>}
                </Card>
              ))}
              <T size={12} color={colors.muted}>To work with a former doctor again, send a new invitation. They keep their account and licence check.</T>
            </>
          ))}
          {tab === 'admins' && (
            <>
              <T size={14} color={colors.muted} style={{ marginBottom: 8 }}>Each administrator signs in with their own account, so the audit trail shows who did what. Invite a co-administrator from the Invite tab.</T>
              {admins.map((m) => (
                <View key={m.userId} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}><T weight="bold">{m.firstName} {m.lastName}{m.you ? ' (you)' : ''}</T><T size={13} color={colors.muted}>{m.email}</T></View>
                  {!m.you && admins.length > 1 && <Button title="Remove" variant="ghost" onPress={() => setRemoving(m)} />}
                </View>
              ))}
            </>
          )}
          {tab === 'invite' && (
            <>
              {verified ? <InviteForm hospitalId={hospitalId} /> : (
                <Card style={{ backgroundColor: '#fffaeb', marginTop: 8 }}>
                  <T weight="bold">Invitations open once you're verified</T>
                  <T size={13} color={colors.muted}>SmartDoc checks every hospital against the national facility registry and its documents first. Upload documents on the SmartDoc website; we usually review within 48 hours.</T>
                </Card>
              )}
              <SectionTitle>Sent invitations</SectionTitle>
              {!invites.data?.length ? <T color={colors.muted}>None yet.</T> : invites.data.map((i) => (
                <View key={i.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}><T weight="bold" size={14}>{i.firstName} {i.lastName} · {i.role === 'ADMIN' ? 'administrator' : 'doctor'}</T><T size={12} color={colors.muted}>{i.email} · {timeAgo(i.createdAt)}</T></View>
                  <Pill label={i.status.toLowerCase()} tone={i.status === 'ACCEPTED' ? 'green' : i.status === 'PENDING' ? 'orange' : 'gray'} />
                  {i.status === 'PENDING' && <Pressable accessibilityRole="button" onPress={() => cancel.mutate(i.id)}><T size={13} style={{ textDecorationLine: 'underline' }}>Cancel</T></Pressable>}
                </View>
              ))}
              <T size={12} color={colors.muted} style={{ marginTop: 10 }}>Importing a list of doctors (CSV/Excel) is on the SmartDoc website.</T>
            </>
          )}
          {tab === 'settings' && <HospitalSettings hospitalId={hospitalId} />}
        </>
      )}
      <RemoveSheet hospitalId={hospitalId} member={removing} onClose={() => setRemoving(null)} />
    </Screen>
  );
}

function RemoveSheet({ hospitalId, member, onClose }: { hospitalId: string; member: Member | null; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const m = useRevokeMember(hospitalId, {
    onSuccess: (r) => { Alert.alert('', r.requeued ? `Access removed. ${r.requeued} open consultation(s) went back to the queue.` : 'Access removed.'); setReason(''); onClose(); },
    onError: errAlert,
  });
  if (!member) return null;
  const doctor = member.role === 'DOCTOR';
  return (
    <Sheet visible onClose={onClose} title={doctor ? `Remove Dr ${member.lastName}?` : `Remove ${member.firstName} ${member.lastName}?`}>
      <Consequences items={doctor ? [
        'They immediately lose access to your hospital’s patients and cases.',
        member.openConsultations > 0 && `${member.openConsultations} open consultation(s) go back to the queue for another doctor. Emergencies go to the whole on-duty pool.`,
        'Their SmartDoc account stays, and any other hospitals they work with are not affected.',
        'Recorded in your audit trail with the reason.',
      ] : ['They can no longer manage this hospital. Their account closes if they have no other hospital.', 'Recorded in your audit trail with the reason.']} />
      <Field label="Reason" hint="For example: no longer works here. The doctor does not see this." value={reason} onChangeText={setReason} multiline />
      <Button title="Remove access" variant="danger" disabled={reason.trim().length < 3} loading={m.isPending} onPress={() => m.mutate({ userId: member.userId, reason: reason.trim() })} />
      <Button title="Keep" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}

function InviteForm({ hospitalId }: { hospitalId: string }) {
  const [f, setF] = useState({ email: '', firstName: '', lastName: '', specialty: '' });
  const [role, setRole] = useState<'DOCTOR' | 'ADMIN'>('DOCTOR');
  const invite = useInvite(hospitalId, { onSuccess: () => { setF({ email: '', firstName: '', lastName: '', specialty: '' }); Alert.alert('', 'Invitation sent'); }, onError: errAlert });
  return (
    <>
      <T size={14} color={colors.muted}>They get a secure link to join. Doctors already on SmartDoc just accept and keep one account.</T>
      <Chips value={role} onChange={setRole} items={[{ value: 'DOCTOR', label: 'Doctor' }, { value: 'ADMIN', label: 'Co-administrator' }]} />
      <Field label="First name" value={f.firstName} onChangeText={(v) => setF({ ...f, firstName: v })} />
      <Field label="Last name" value={f.lastName} onChangeText={(v) => setF({ ...f, lastName: v })} />
      <Field label="Email" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} autoCapitalize="none" keyboardType="email-address" />
      {role === 'DOCTOR' && <Field label="Specialty (optional)" value={f.specialty} onChangeText={(v) => setF({ ...f, specialty: v })} />}
      <Button title="Send invitation" disabled={!f.email || !f.firstName || !f.lastName} loading={invite.isPending} onPress={() => invite.mutate({ ...f, role, specialty: f.specialty || undefined })} />
    </>
  );
}

function HospitalSettings({ hospitalId }: { hospitalId: string }) {
  const q = useHospital(hospitalId);
  const [fee, setFee] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const save = useUpdateHospital(hospitalId, { onSuccess: () => Alert.alert('', 'Saved'), onError: errAlert });
  if (q.isLoading || !q.data) return <Loader />;
  return (
    <>
      <Card style={{ marginBottom: 12 }}>
        <T weight="bold" style={{ marginBottom: 8 }}>Consultation fee</T>
        <Field label="Fee (₦)" hint="Charged before a non-emergency consultation starts. Emergencies are never charged up-front." keyboardType="number-pad" value={fee ?? String((q.data.consultationFeeKobo ?? 0) / 100)} onChangeText={setFee} />
        <Button title="Save" disabled={fee === null} loading={save.isPending} onPress={() => save.mutate({ consultationFeeKobo: Math.round(Number(fee) * 100) })} />
      </Card>
      <Card style={{ marginBottom: 12 }}>
        <T weight="bold">Verification</T>
        <T size={13} color={colors.muted}>Status: {q.data.verificationStatus.toLowerCase()}. Upload registration documents on the SmartDoc website.</T>
      </Card>
      <Card style={{ borderWidth: 1, borderColor: '#fecdca' }}>
        <T weight="bold" color={colors.red}>Close this hospital on SmartDoc</T>
        <T size={13} color={colors.muted} style={{ marginBottom: 10 }}>All your doctors lose access through this hospital and patient consents end. This cannot be undone.</T>
        <Button title="Close hospital…" variant="danger" onPress={() => setClosing(true)} />
      </Card>
      <CloseHospitalSheet visible={closing} onClose={() => setClosing(false)} hospitalId={hospitalId} hospitalName={q.data.name} />
    </>
  );
}

function CloseHospitalSheet({ visible, onClose, hospitalId, hospitalName }: { visible: boolean; onClose: () => void; hospitalId: string; hospitalName: string }) {
  const { signOut } = useAuth();
  const mfa = useMfaStatus();
  const reauth = useReauth();
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState('');
  const needs2fa = !!mfa.data?.enabled;
  const m = useCloseHospital(hospitalId, {
    onSuccess: (r) => { Alert.alert('', `${hospitalName} is closed. ${r.doctorsRemoved} doctor(s) removed.`); void signOut().then(() => router.replace('/')); },
    onError: errAlert,
  });
  const matches = typed.trim().toLowerCase() === hospitalName.trim().toLowerCase();
  return (
    <Sheet visible={visible} onClose={onClose} title="Close hospital">
      <Consequences title={`This permanently closes ${hospitalName} on SmartDoc.`} items={[
        'Every doctor loses access through this hospital (their other hospitals are not affected).',
        'Open consultations go back to the queue; no patient is left without a doctor.',
        'Administrator accounts with no other hospital are closed. You will be signed out.',
        'Records stay in the audit trail as the law requires.',
      ]} />
      <Field label={`Type the hospital name to confirm: ${hospitalName}`} value={typed} onChangeText={setTyped} />
      <Field label="Reason (optional)" value={reason} onChangeText={setReason} multiline />
      <ReauthFields state={reauth} needsSecondFactor={needs2fa} />
      <Button title="Close hospital" variant="danger" disabled={!matches || !reauthReady(reauth.value, needs2fa)} loading={m.isPending} onPress={() => m.mutate({ ...reauth.value, confirmName: typed.trim(), reason: reason.trim() || undefined })} />
      <Button title="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}
