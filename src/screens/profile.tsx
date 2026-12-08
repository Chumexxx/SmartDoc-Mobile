import { useState } from 'react';
import { Alert, Linking, Pressable, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth, useMe } from '../auth/AuthContext';
import { meService } from '../services/me.service';
import {
  useAccessLog, useAddHistory, useChangeAuthenticatorConfirm, useChangeAuthenticatorStart, useChangePassword, useConsents, useDeleteAccount, useDeletionPreview,
  useDisableMfa, useGrantConsent, useHospitalSearch, useMfaStatus, useNewRecoveryCodes, usePatientProfile, useRemoveHistory, useRevokeConsent, useSignOutEverywhere,
  useUpdateMe, useUpdatePatientProfile,
} from '../hooks/account';
import { useMyHospitals, useResignHospital, useSetDuty } from '../hooks/care';
import { Chips, Consequences, Row, SectionTitle, Sheet, errAlert, useDebounced } from '../components/common';
import { AuthenticatorEnrol, RecoveryCodes, ReauthFields, reauthReady, useReauth } from '../components/security';
import { Button, Card, Field, H1, Loader, Pill, Screen, Sub, T, colors, fmtDateTime } from '../ui';

type Section = 'account' | 'medical' | 'consent' | 'security' | 'privacy';

export function Profile() {
  const me = useMe();
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const patient = me.role === 'PATIENT';
  const [section, setSection] = useState<Section>('account');
  return (
    <Screen>
      <H1>{me.firstName} {me.lastName}</H1>
      <Sub>{me.email}</Sub>
      <Chips value={section} onChange={setSection} items={[
        { value: 'account', label: t('profile.account') },
        ...(patient ? [{ value: 'medical' as const, label: t('profile.medical') }, { value: 'consent' as const, label: t('profile.consents') }] : []),
        { value: 'security', label: t('profile.security') },
        { value: 'privacy', label: t('profile.privacy') },
      ]} />
      {section === 'account' && <Account />}
      {section === 'medical' && <Medical />}
      {section === 'consent' && <Consent />}
      {section === 'security' && <Security />}
      {section === 'privacy' && <Privacy />}
      <SectionTitle>More</SectionTitle>
      {me.role !== 'ADMIN' && me.role !== 'SUPER_ADMIN' && <Row label="Help & support" onPress={() => router.push('/support')} />}
      <Row label="Help centre" onPress={() => router.push('/help')} />
      <Button title={t('common.signOut')} variant="ghost" style={{ marginTop: 16 }} onPress={() => void signOut().then(() => router.replace('/'))} />
      <Pressable accessibilityRole="button" onPress={() => void Linking.openURL('tel:112')}><T size={12} color={colors.muted} style={{ textAlign: 'center', marginTop: 12 }}>{t('common.emergencyLine')}</T></Pressable>
    </Screen>
  );
}

// ─── Account ───────────────────────────────────────────────────────────────

function Account() {
  const me = useMe();
  const { t } = useTranslation();
  const { reloadUser } = useAuth();
  const [f, setF] = useState({ firstName: me.firstName, lastName: me.lastName, phone: me.phone ?? '' });
  const save = useUpdateMe({ onSuccess: async () => { await reloadUser(); Alert.alert('', 'Saved'); }, onError: errAlert });
  return (
    <>
      <Field label={t('common.firstName')} value={f.firstName} onChangeText={(v) => setF({ ...f, firstName: v })} />
      <Field label={t('common.lastName')} value={f.lastName} onChangeText={(v) => setF({ ...f, lastName: v })} />
      <Field label={t('common.phone')} value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" hint="e.g. +2348012345678" />
      <Button title={t('common.save')} variant="secondary" loading={save.isPending} onPress={() => save.mutate({ firstName: f.firstName, lastName: f.lastName, phone: f.phone || null })} />
      {me.role === 'DOCTOR' && <DoctorCard />}
      {me.role === 'DOCTOR' && <MyHospitals />}
      {me.role === 'HOSPITAL' && me.memberships.map((m) => <Card key={m.hospitalId} style={{ marginTop: 12 }}><T weight="bold">{m.hospitalName}</T><T size={13} color={colors.muted}>Administrator{m.hospitalVerified ? '' : ' · awaiting verification'}</T></Card>)}
    </>
  );
}

function DoctorCard() {
  const me = useMe();
  const { reloadUser } = useAuth();
  const duty = useSetDuty({ onSuccess: () => void reloadUser(), onError: errAlert });
  if (!me.doctor) return null;
  return (
    <Card style={{ marginTop: 16 }}>
      <T weight="bold">MDCN {me.doctor.mdcnLicenseNumber}</T>
      <T size={13} color={colors.muted}>{me.doctor.specialty ?? 'General practice'} · licence {me.doctor.verificationStatus.toLowerCase()}</T>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <T>On duty (receive new cases)</T>
        <Switch value={me.doctor.onDuty} disabled={me.doctor.verificationStatus !== 'VERIFIED' || !me.memberships.length} onValueChange={(v) => duty.mutate(v)} accessibilityLabel="On duty" />
      </View>
    </Card>
  );
}

type MyHospital = NonNullable<ReturnType<typeof useMyHospitals>['data']>[number];

function MyHospitals() {
  const q = useMyHospitals();
  const [leaving, setLeaving] = useState<MyHospital | null>(null);
  const [reason, setReason] = useState('');
  const resign = useResignHospital({
    onSuccess: (r) => { Alert.alert('', r.requeued ? `You left. ${r.requeued} open case(s) went back to the queue.` : 'You left the hospital.'); setLeaving(null); setReason(''); },
    onError: errAlert,
  });
  const active = q.data?.filter((h) => h.active) ?? [];
  const past = q.data?.filter((h) => !h.active) ?? [];
  return (
    <>
      <SectionTitle>My hospitals</SectionTitle>
      <T size={13} color={colors.muted} style={{ marginBottom: 6 }}>Hospitals invite doctors. To join another hospital, ask it to invite you — you keep this one account.</T>
      {q.isLoading ? <Loader /> : !active.length ? <T color={colors.muted}>You are not with any hospital right now.</T> : active.map((h) => (
        <View key={h.hospitalId} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
          <View style={{ flex: 1 }}><T weight="bold">{h.name}</T><T size={12} color={colors.muted}>{[h.city, h.state].filter(Boolean).join(', ')} · since {fmtDateTime(h.joinedAt)}{h.openConsultations ? ` · ${h.openConsultations} open` : ''}</T></View>
          <Pressable accessibilityRole="button" onPress={() => setLeaving(h)}><T color={colors.red} size={14}>Leave</T></Pressable>
        </View>
      ))}
      {past.map((h) => <T key={h.hospitalId} size={12} color={colors.muted} style={{ marginTop: 6 }}>{h.name} · {h.endedBy === 'DOCTOR' ? 'you left' : 'access ended by the hospital'}{h.endedAt ? ` ${fmtDateTime(h.endedAt)}` : ''}</T>)}
      <Sheet visible={!!leaving} onClose={() => setLeaving(null)} title={`Leave ${leaving?.name ?? ''}?`}>
        <Consequences tone="gray" items={[
          `You stop receiving cases through ${leaving?.name} and lose access to its patients.`,
          !!leaving?.openConsultations && `${leaving.openConsultations} open consultation(s) go back to the queue so another doctor continues the care.`,
          'Your account and any other hospitals are not affected.',
        ]} />
        <Field label="Note to the hospital (optional)" value={reason} onChangeText={setReason} multiline />
        <Button title="Leave hospital" variant="danger" loading={resign.isPending} onPress={() => leaving && resign.mutate({ hospitalId: leaving.hospitalId, reason: reason.trim() || undefined })} />
        <Button title="Stay" variant="ghost" onPress={() => setLeaving(null)} />
      </Sheet>
    </>
  );
}

// ─── Medical profile ───────────────────────────────────────────────────────

function Medical() {
  const { t } = useTranslation();
  const profile = usePatientProfile();
  const [p, setP] = useState<Record<string, string>>({});
  const save = useUpdatePatientProfile({ onSuccess: () => { setP({}); Alert.alert('', 'Saved'); }, onError: errAlert });
  const pr = profile.data;
  if (!pr) return <Loader />;
  const submit = () => {
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(p).filter(([, v]) => v.trim()));
    if (body.heightCm) body.heightCm = Number(body.heightCm);
    if (body.weightKg) body.weightKg = Number(body.weightKg);
    save.mutate(body as never);
  };
  const field = (k: string, label: string, current: unknown, extra: object = {}) => (
    <Field label={label} placeholder={current == null ? '' : String(current)} value={p[k] ?? ''} onChangeText={(v) => setP({ ...p, [k]: v })} {...extra} />
  );
  return (
    <>
      {field('dateOfBirth', t('profile.dob'), pr.dateOfBirth ?? 'YYYY-MM-DD')}
      {field('genotype', t('profile.genotype'), pr.genotype ?? 'AA / AS / SS…', { autoCapitalize: 'characters' })}
      {field('bloodGroup', t('profile.bloodGroup'), pr.bloodGroup ?? 'O+', { autoCapitalize: 'characters' })}
      {field('heightCm', t('profile.height'), pr.heightCm, { keyboardType: 'number-pad' })}
      {field('weightKg', t('profile.weight'), pr.weightKg, { keyboardType: 'decimal-pad' })}
      {field('state', t('profile.state'), pr.state)}
      {field('emergencyContactName', t('profile.emergencyContact'), pr.emergencyContactName)}
      {field('emergencyContactPhone', t('common.phone'), pr.emergencyContactPhone, { keyboardType: 'phone-pad' })}
      <Button title={t('common.save')} disabled={!Object.keys(p).length} loading={save.isPending} onPress={submit} />
      <History kind="allergies" title={t('profile.allergies')} field="substance" placeholder="e.g. Penicillin" items={pr.allergies.map((a) => ({ id: a.id, label: `${a.substance}${a.reaction ? ` — ${a.reaction}` : ''}` }))} />
      <History kind="medications" title={t('profile.medications')} field="name" placeholder="e.g. Metformin 500 mg" items={pr.medications.map((m) => ({ id: m.id, label: [m.name, m.dose, m.frequency].filter(Boolean).join(' · ') }))} />
      <History kind="conditions" title={t('profile.conditions')} field="name" placeholder="e.g. Asthma" items={pr.conditions.map((c) => ({ id: c.id, label: c.name }))} />
    </>
  );
}

function History({ kind, title, field, placeholder, items }: { kind: 'allergies' | 'medications' | 'conditions'; title: string; field: string; placeholder: string; items: { id: string; label: string }[] }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const add = useAddHistory(kind, { onSuccess: () => setDraft(''), onError: errAlert });
  const remove = useRemoveHistory(kind, { onError: errAlert });
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      {!items.length ? <T color={colors.muted}>{t('common.none')}</T> : items.map((i) => (
        <View key={i.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}><T size={14} style={{ flex: 1 }}>{i.label}</T><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${i.label}`} onPress={() => remove.mutate(i.id)}><T size={13} color={colors.red}>Remove</T></Pressable></View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginTop: 6 }}>
        <View style={{ flex: 1 }}><Field label="" placeholder={placeholder} value={draft} onChangeText={setDraft} /></View>
        <Button title={t('profile.add')} variant="secondary" disabled={!draft.trim()} loading={add.isPending} onPress={() => add.mutate({ [field]: draft.trim() })} style={{ marginBottom: 14 }} />
      </View>
    </>
  );
}

// ─── Hospital access (consent) ─────────────────────────────────────────────

function Consent() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const consents = useConsents();
  const profile = usePatientProfile();
  const hospitals = useHospitalSearch(useDebounced(q.trim(), 300));
  const grant = useGrantConsent({ onError: errAlert });
  const revoke = useRevokeConsent({ onError: errAlert });
  const prefer = useUpdatePatientProfile({ onError: errAlert });
  const active = consents.data?.filter((c) => !c.revokedAt) ?? [];
  return (
    <>
      <T size={14} color={colors.muted} style={{ marginBottom: 8 }}>Hospitals can only see your information if you allow it here. Your preferred hospital gets your cases first.</T>
      {!active.length ? <T color={colors.muted}>{t('common.none')}</T> : active.map((c) => (
        <Card key={c.id} style={{ marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><T weight="bold" style={{ flex: 1 }}>{c.hospitalName}</T>{profile.data?.preferredHospitalId === c.hospitalId && <Pill label="Preferred" tone="green" />}</View>
          <T size={12} color={colors.muted}>{c.scope === 'FULL_RECORD' ? t('profile.fullRecord') : t('profile.encountersOnly')} · since {fmtDateTime(c.grantedAt)}</T>
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 8 }}>
            {profile.data?.preferredHospitalId !== c.hospitalId && <Pressable accessibilityRole="button" onPress={() => prefer.mutate({ preferredHospitalId: c.hospitalId })}><T size={13} style={{ textDecorationLine: 'underline' }}>Make preferred</T></Pressable>}
            <Pressable accessibilityRole="button" onPress={() => revoke.mutate(c.id)}><T size={13} color={colors.red}>{t('profile.revoke')}</T></Pressable>
          </View>
        </Card>
      ))}
      <SectionTitle>{t('profile.grantAccess')}</SectionTitle>
      <Field label={t('common.search')} value={q} onChangeText={setQ} />
      {hospitals.data?.filter((h) => !active.some((c) => c.hospitalId === h.id)).slice(0, 10).map((h) => (
        <View key={h.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
          <T weight="bold">{h.name}</T><T size={12} color={colors.muted}>{[h.city, h.state].filter(Boolean).join(', ')}</T>
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 6 }}>
            <Pressable accessibilityRole="button" onPress={() => grant.mutate({ hospitalId: h.id, scope: 'ENCOUNTERS_ONLY' })}><T size={13} style={{ textDecorationLine: 'underline' }}>{t('profile.encountersOnly')}</T></Pressable>
            <Pressable accessibilityRole="button" onPress={() => grant.mutate({ hospitalId: h.id, scope: 'FULL_RECORD' })}><T size={13} style={{ textDecorationLine: 'underline' }}>{t('profile.fullRecord')}</T></Pressable>
          </View>
        </View>
      ))}
    </>
  );
}

// ─── Security ──────────────────────────────────────────────────────────────

type MfaAction = 'codes' | 'change' | 'disable';

function Security() {
  const { t } = useTranslation();
  const status = useMfaStatus();
  const [action, setAction] = useState<MfaAction | null>(null);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const change = useChangePassword({ onSuccess: () => { setPw({ currentPassword: '', newPassword: '' }); Alert.alert('', 'Password changed. Other devices were signed out.'); }, onError: errAlert });
  const logoutAll = useSignOutEverywhere({ onSuccess: () => router.replace('/login') });
  const s = status.data;
  return (
    <>
      <Card style={{ marginBottom: 16, backgroundColor: s?.enabled ? '#ecfdf3' : '#fffaeb' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <T weight="bold" style={{ flex: 1 }}>Two-step verification</T>
          {s && <Pill label={s.enabled ? 'On' : 'Off'} tone={s.enabled ? 'green' : 'orange'} />}
        </View>
        {!s ? <Loader /> : !s.enabled ? (
          <>
            <T size={13} color={colors.muted} style={{ marginBottom: 10 }}>{s.recommended ? 'Recommended for your account because you can see patient information.' : 'Recommended.'} After your password you also enter a code from an app on your phone, so a stolen password alone isn’t enough.</T>
            <Button title="Turn on" onPress={() => router.push('/mfa-setup')} />
          </>
        ) : (
          <>
            <T size={13} color={colors.muted}>On since {s.enabledAt ? fmtDateTime(s.enabledAt) : '—'}.</T>
            <T size={13} color={s.recoveryCodesLeft <= 2 ? colors.red : colors.muted} style={{ marginBottom: 10 }}>{s.recoveryCodesLeft} of 10 recovery codes left{s.recoveryCodesLeft <= 2 ? ' — create new ones now.' : '.'}</T>
            <Button title="Get new recovery codes" variant="secondary" onPress={() => setAction('codes')} style={{ marginBottom: 8 }} />
            <Button title="Move to a new phone or app" variant="secondary" onPress={() => setAction('change')} style={{ marginBottom: 8 }} />
            {s.required ? <T size={12} color={colors.muted}>Your organisation requires two-step verification for your role, so it can’t be turned off.</T> : <Button title="Turn off" variant="ghost" onPress={() => setAction('disable')} />}
          </>
        )}
      </Card>
      <T weight="bold" style={{ marginBottom: 8 }}>{t('profile.changePassword')}</T>
      <Field label={t('profile.currentPassword')} value={pw.currentPassword} onChangeText={(v) => setPw({ ...pw, currentPassword: v })} secureTextEntry />
      <Field label={t('auth.newPassword')} value={pw.newPassword} onChangeText={(v) => setPw({ ...pw, newPassword: v })} secureTextEntry hint={t('auth.passwordHint')} />
      <Button title={t('profile.changePassword')} variant="secondary" disabled={!pw.currentPassword || !pw.newPassword} loading={change.isPending} onPress={() => change.mutate(pw)} />
      <Button title="Sign out of all devices" variant="ghost" loading={logoutAll.isPending} onPress={() => Alert.alert('Sign out everywhere?', 'You will need to sign in again on every device.', [{ text: 'Cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => logoutAll.mutate() }])} style={{ marginTop: 8 }} />
      {action && <MfaActionSheet action={action} onClose={() => setAction(null)} />}
    </>
  );
}

function MfaActionSheet({ action, onClose }: { action: MfaAction; onClose: () => void }) {
  const reauth = useReauth();
  const [codes, setCodes] = useState<string[] | null>(null);
  const [enrol, setEnrol] = useState<{ otpauthUrl: string; secret: string } | null>(null);
  const [newCode, setNewCode] = useState('');
  const newCodes = useNewRecoveryCodes({ onSuccess: (r) => setCodes(r.recoveryCodes), onError: errAlert });
  const start = useChangeAuthenticatorStart({ onSuccess: setEnrol, onError: errAlert });
  const confirm = useChangeAuthenticatorConfirm({ onSuccess: () => { Alert.alert('', 'Your new authenticator is set up. The old one no longer works.'); onClose(); }, onError: errAlert });
  const disable = useDisableMfa({ onSuccess: () => { Alert.alert('', 'Two-step verification is off.'); onClose(); }, onError: errAlert });
  const title = action === 'codes' ? 'New recovery codes' : action === 'change' ? 'Move to a new phone or app' : 'Turn off two-step verification';
  const ready = reauthReady(reauth.value, true);
  return (
    <Sheet visible onClose={onClose} title={title}>
      {codes ? <RecoveryCodes codes={codes} onDone={onClose} doneLabel="Done" /> : enrol ? (
        <>
          <AuthenticatorEnrol otpauthUrl={enrol.otpauthUrl} secret={enrol.secret} />
          <Field label="6-digit code from the new app" value={newCode} onChangeText={(v) => setNewCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
          <Button title="Switch to this app" disabled={newCode.length !== 6} loading={confirm.isPending} onPress={() => confirm.mutate(newCode)} />
        </>
      ) : (
        <>
          <T size={14} style={{ marginBottom: 12 }}>
            {action === 'codes' && 'Your old recovery codes stop working as soon as new ones are created.'}
            {action === 'change' && 'Confirm it’s you with your current app (or a recovery code). The old app keeps working until the new one is confirmed.'}
            {action === 'disable' && 'Your account will be protected by your password alone. We’ll email you to confirm.'}
          </T>
          <ReauthFields state={reauth} needsSecondFactor />
          {action === 'codes' && <Button title="Create new codes" disabled={!ready} loading={newCodes.isPending} onPress={() => newCodes.mutate(reauth.value)} />}
          {action === 'change' && <Button title="Continue" disabled={!ready} loading={start.isPending} onPress={() => start.mutate(reauth.value)} />}
          {action === 'disable' && <Button title="Turn off" variant="danger" disabled={!ready} loading={disable.isPending} onPress={() => disable.mutate(reauth.value)} />}
        </>
      )}
    </Sheet>
  );
}

// ─── Privacy & data rights ─────────────────────────────────────────────────

function Privacy() {
  const me = useMe();
  const { t } = useTranslation();
  const log = useAccessLog(me.role === 'PATIENT');
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <T size={14} color={colors.muted} style={{ marginBottom: 10 }}>Under the Nigeria Data Protection Act you can get a copy of your data or ask us to delete it.</T>
      <Button title={t('profile.export')} variant="secondary" onPress={() => void meService.exportData().catch(errAlert)} />
      {me.role !== 'SUPER_ADMIN'
        ? <Button title={t('profile.deleteAccount')} variant="danger" style={{ marginTop: 8 }} onPress={() => setDeleting(true)} />
        : <T size={12} color={colors.muted} style={{ marginTop: 8 }}>The super administrator account can’t be deleted from the app.</T>}
      {me.role === 'PATIENT' && (
        <>
          <SectionTitle>{t('profile.accessLog')}</SectionTitle>
          {!log.data?.length ? <T color={colors.muted}>No one else has opened your records.</T> : log.data.map((r, i) => (
            <View key={i} style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.line }}>
              <T size={14} weight="medium">{r.actorName ?? 'System'} <T size={12} color={colors.muted}>({r.actorRole?.toLowerCase().replace('_', ' ')})</T></T>
              <T size={12} color={colors.muted}>{r.description} · {fmtDateTime(r.at)}</T>
            </View>
          ))}
        </>
      )}
      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
    </>
  );
}

/** Explains what deletion does for this account, then asks for "DELETE", the password and (if on) a code. */
function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const { signOut } = useAuth();
  const preview = useDeletionPreview(true);
  const reauth = useReauth();
  const [typed, setTyped] = useState('');
  const [closeHospitals, setCloseHospitals] = useState(false);
  const del = useDeleteAccount({
    onSuccess: async (r) => { await signOut(); router.replace('/'); Alert.alert('', r.hospitalsClosed ? `Your account and ${r.hospitalsClosed} hospital(s) were closed.` : 'Your account has been deleted.'); },
    onError: errAlert,
  });
  const p = preview.data;
  const needs2fa = !!p?.needsSecondFactor;
  const soleAdmin = !!p?.soleAdminOf.length;
  const ready = typed === 'DELETE' && reauthReady(reauth.value, needs2fa) && (!soleAdmin || closeHospitals);
  return (
    <Sheet visible onClose={onClose} title="Delete your account">
      {!p ? <Loader /> : !p.canDelete ? <Consequences tone="gray" items={[p.blockedReason]} /> : (
        <>
          <Consequences title="This can’t be undone." items={[
            `Your name, contact details${me.role === 'PATIENT' ? ', medical profile' : ''} and sign-in are erased, and you’re signed out everywhere.`,
            me.role === 'PATIENT' && 'Hospitals you shared records with lose access. Notes doctors wrote are kept, de-identified, as the law requires.',
            me.role === 'DOCTOR' && p.hospitals.length > 0 && `You leave ${p.hospitals.map((h) => h.name).join(', ')}.`,
            p.openConsultations > 0 && `${p.openConsultations} open consultation(s) ${me.role === 'PATIENT' ? 'will be closed' : 'go back to the queue for another doctor'}.`,
            'The audit trail keeps a record that the account existed.',
          ]} />
          {soleAdmin && (
            <Pressable onPress={() => setCloseHospitals(!closeHospitals)} accessibilityRole="checkbox" accessibilityState={{ checked: closeHospitals }} style={{ flexDirection: 'row', gap: 10, borderWidth: 1, borderColor: '#fecdca', borderRadius: 10, padding: 12, marginBottom: 14 }}>
              <View style={{ width: 22, height: 22, borderRadius: 4, borderWidth: 1.5, borderColor: colors.red, backgroundColor: closeHospitals ? colors.red : colors.white, alignItems: 'center', justifyContent: 'center' }}>{closeHospitals && <T color={colors.white} size={13}>✓</T>}</View>
              <T size={13} style={{ flex: 1 }}>You’re the only administrator of <T size={13} weight="bold">{p.soleAdminOf.map((h) => h.name).join(', ')}</T>. Deleting your account <T size={13} weight="bold">closes it</T>: {p.soleAdminOf.reduce((n, h) => n + h.doctors, 0)} doctor(s) lose access through it. To avoid this, invite a co-administrator first.</T>
            </Pressable>
          )}
          <Field label='Type "DELETE" to confirm' value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
          <ReauthFields state={reauth} needsSecondFactor={needs2fa} />
          <Button title="Delete my account" variant="danger" disabled={!ready} loading={del.isPending} onPress={() => del.mutate({ ...reauth.value, confirm: 'DELETE', closeHospitals })} />
        </>
      )}
      <Button title="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}
