import { useEffect, useState } from 'react';
import { Alert, Image, Modal, Pressable, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { type SessionPayload } from '../api/http';
import { ApiError, errorMessage } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { authService, mfaService } from '../services/auth.service';
import { keys } from '../hooks/keys';
import { AuthenticatorEnrol, RecoveryCodes } from '../components/security';
import { SignInAlternatives } from './altSignIn';
import { Button, ErrorText, Field, H1, Loader, Screen, Sub, T, colors } from '../ui';
import i18n, { LANGUAGES } from '../i18n';

const lang = () => (['en', 'pcm', 'yo', 'ha', 'ig'].includes(i18n.language) ? i18n.language : 'en') as 'en';

export function LanguageRow() {
  const { i18n: i } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 }}>
      {LANGUAGES.map((l) => (
        <Pressable key={l.code} onPress={() => void i.changeLanguage(l.code)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: i.language === l.code ? colors.ink : colors.surface }}>
          <T size={13} color={i.language === l.code ? colors.white : colors.ink}>{l.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function Welcome() {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState(false);
  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Image source={require('../../assets/logo.png')} style={{ width: 40, height: 40 }} resizeMode="contain" />
          <T weight="bold" size={36}>SmartDoc</T>
        </View>
        <T color={colors.muted} size={14} style={{ textAlign: 'center' }}>{t('brand.tagline')}</T>
        <LanguageRow />
      </View>
      <Button title={t('common.getStarted')} onPress={() => setSheet(true)} />
      <Pressable onPress={() => router.push('/login')} style={{ padding: 16 }}>
        <T style={{ textAlign: 'center' }} color={colors.muted}>{t('landing.haveAccount')} <T weight="bold">{t('landing.loginInstead')}</T></T>
      </Pressable>
      <Pressable onPress={() => router.push('/help')} style={{ paddingBottom: 12 }}><T size={13} style={{ textAlign: 'center', textDecorationLine: 'underline' }}>Help centre</T></Pressable>
      <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>{t('common.emergencyLine')}</T>
      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.2)' }} onPress={() => setSheet(false)} />
        <View style={{ backgroundColor: colors.white, borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 24, paddingBottom: 40 }}>
          <T weight="bold" size={20} style={{ marginBottom: 12 }}>{t('landing.createAccount')}</T>
          {[
            { title: t('landing.patient'), desc: t('landing.patientDesc'), to: '/register-patient' as const },
            { title: t('landing.hospital'), desc: t('landing.hospitalDesc'), to: '/register-hospital' as const },
          ].map((c, i) => (
            <Pressable key={c.to} onPress={() => { setSheet(false); router.push(c.to); }} style={{ paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
              <T weight="bold" size={18}>{c.title}</T><T color={colors.muted} size={14}>{c.desc}</T>
            </Pressable>
          ))}
          <T size={12} color={colors.muted} style={{ marginTop: 8 }}>Doctors join SmartDoc by invitation from their hospital.</T>
        </View>
      </Modal>
    </Screen>
  );
}

export function Login() {
  const { t } = useTranslation();
  const { applySession } = useAuth();
  const params = useLocalSearchParams<{ next?: string; mfaToken?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Phone, Google or Apple sign-in hands over here when two-step verification is on.
  const [mfaToken, setMfaToken] = useState<string | null>(params.mfaToken ?? null);
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async (s: SessionPayload, recoveryCodesLeft?: number | null) => {
    await applySession(s);
    if (recoveryCodesLeft !== undefined && recoveryCodesLeft !== null && recoveryCodesLeft <= 2) {
      Alert.alert('Recovery codes running low', `You have ${recoveryCodesLeft} left. Create new ones in Profile → Security.`);
    }
    router.replace(s.mfaSetupRequired ? '/mfa-setup' : ((params.next as '/home' | undefined) ?? '/home'));
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mfaToken) {
        const r = await authService.loginMfa(mfaToken, useRecovery ? { recoveryCode: code.trim() } : { code });
        return await finish(r as unknown as SessionPayload, r.recoveryCodesLeft);
      }
      const r = await authService.login(email, password);
      if (r.mfaRequired) setMfaToken(r.mfaToken);
      else await finish(r as unknown as SessionPayload);
    } catch (e) {
      if (e instanceof ApiError && (e.details as { code?: string } | undefined)?.code === 'EMAIL_NOT_VERIFIED') {
        await authService.resendVerification(email).catch(() => undefined);
        router.push({ pathname: '/verify-email', params: { email } });
        return;
      }
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <H1>{mfaToken ? t('auth.mfaTitle') : t('auth.loginTitle')}</H1>
      <Sub>{mfaToken ? (useRecovery ? 'Enter one of the recovery codes you saved. Each works once.' : t('auth.mfaSubtitle')) : t('auth.loginSubtitle')}</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {mfaToken ? (
        <>
          {useRecovery
            ? <Field label="Recovery code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" placeholder="XXXXX-XXXXX" maxLength={11} autoFocus />
            : <Field label={t('auth.code')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} autoFocus textContentType="oneTimeCode" />}
          <Pressable onPress={() => { setUseRecovery(!useRecovery); setCode(''); setError(null); }} style={{ marginBottom: 12 }}>
            <T size={14} style={{ textDecorationLine: 'underline' }}>{useRecovery ? 'Use my authenticator app' : "Can't use your authenticator? Use a recovery code"}</T>
          </Pressable>
          <Pressable onPress={() => { setMfaToken(null); setCode(''); setUseRecovery(false); }}><T size={13} color={colors.muted}>Use a different account</T></Pressable>
        </>
      ) : (
        <>
          <Field label={t('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
          <Field label={t('common.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" />
          <Pressable onPress={() => router.push('/forgot')}><T size={14} style={{ textAlign: 'right', marginBottom: 20, textDecorationLine: 'underline' }}>{t('auth.forgot')}</T></Pressable>
        </>
      )}
      <View style={{ flex: 1 }} />
      <Button title={mfaToken ? t('auth.verify') : t('auth.login')} loading={busy} onPress={() => void submit()} />
      {!mfaToken && <SignInAlternatives />}
      {!mfaToken && <Pressable onPress={() => router.push('/help')} style={{ padding: 14 }}><T size={13} style={{ textAlign: 'center' }} color={colors.muted}>Need help signing in? <T size={13} weight="medium">Help centre</T></T></Pressable>}
    </Screen>
  );
}

export function RegisterPatient() {
  const { t } = useTranslation();
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '' });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <Screen>
      <H1>{t('auth.registerTitle')}</H1>
      <Sub>{t('auth.registerSubtitle')}</Sub>
      {error && <ErrorText error={new Error(error)} />}
      <Field label={t('common.firstName')} value={f.firstName} onChangeText={set('firstName')} autoComplete="given-name" />
      <Field label={t('common.lastName')} value={f.lastName} onChangeText={set('lastName')} autoComplete="family-name" />
      <Field label={t('common.email')} value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
      <Field label={`${t('common.phone')} (${t('common.optional')})`} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="0803 123 4567" />
      <Field label={t('common.password')} value={f.password} onChangeText={set('password')} secureTextEntry hint={t('auth.passwordHint')} textContentType="newPassword" />
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 20 }}>
        <Switch value={consent} onValueChange={setConsent} />
        <T size={13} style={{ flex: 1 }}>{t('auth.consent')}</T>
      </View>
      <Button title={t('landing.createAccount')} loading={busy} disabled={!consent} onPress={async () => {
        setBusy(true);
        setError(null);
        try {
          await authService.registerPatient({ ...f, phone: f.phone || undefined, preferredLanguage: lang(), acceptDataProcessing: true });
          router.replace({ pathname: '/verify-email', params: { email: f.email } });
        } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

type Facility = Awaited<ReturnType<typeof authService.searchFacilities>>[number];

/** Hospitals register as a facility in Nigeria's Health Facility Registry; name, state and LGA come from the registry. */
function FacilityPicker({ value, onChange }: { value: Facility | null; onChange: (f: Facility | null) => void }) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const results = useQuery({ queryKey: keys.facilities(debounced), queryFn: () => authService.searchFacilities(debounced), enabled: debounced.length >= 2 });
  if (value) {
    return (
      <View style={{ borderWidth: 1, borderColor: colors.ink, borderRadius: 12, padding: 14, marginBottom: 14 }}>
        <T size={12} color={colors.muted}>Registering as</T>
        <T weight="bold">{value.name}</T>
        <T size={13} color={colors.muted}>{[value.lga, value.state].filter(Boolean).join(', ')} · {[value.ownership, value.facilityLevel].filter(Boolean).join(' · ')}</T>
        <T size={12} color={colors.muted}>Facility code {value.facilityCode}</T>
        <Pressable onPress={() => onChange(null)} style={{ marginTop: 6 }}><T size={13} style={{ textDecorationLine: 'underline' }}>Choose a different facility</T></Pressable>
      </View>
    );
  }
  return (
    <View style={{ marginBottom: 14 }}>
      <Field label="Find your hospital in the national facility registry" hint="Search by name or facility code. Only facilities in Nigeria's Health Facility Registry can register." value={q} onChangeText={setQ} autoCorrect={false} />
      {debounced.length >= 2 && (results.isLoading ? <Loader /> : !results.data?.length ? (
        <T size={13} color={colors.muted}>No facility matches “{debounced}”. Check the spelling, or contact SmartDoc support if it is missing.</T>
      ) : results.data.map((f) => (
        <Pressable key={f.facilityCode} disabled={!f.available} onPress={() => onChange(f)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line, opacity: f.available ? 1 : 0.55 }}>
          <T weight="medium">{f.name}</T>
          <T size={12} color={colors.muted}>{[f.lga, f.state].filter(Boolean).join(', ')} · {f.facilityCode}</T>
          {!f.available && <T size={12} color={colors.red}>Already on SmartDoc or not active in the registry.</T>}
        </Pressable>
      )))}
    </View>
  );
}

export function RegisterHospital() {
  const [step, setStep] = useState(1);
  const [facility, setFacility] = useState<Facility | null>(null);
  const [h, setH] = useState({ email: '', phone: '', address: '', specialties: '' });
  const [emergency, setEmergency] = useState(false);
  const [a, setA] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen>
      <H1>{step === 1 ? 'Register your hospital' : 'Administrator account'}</H1>
      <Sub>Step {step} of 2 · SmartDoc checks every hospital before it can invite doctors or receive patients.</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {step === 1 ? (
        <>
          <FacilityPicker value={facility} onChange={setFacility} />
          <Field label="Hospital email" value={h.email} onChangeText={(v) => setH({ ...h, email: v })} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Phone" value={h.phone} onChangeText={(v) => setH({ ...h, phone: v })} keyboardType="phone-pad" />
          <Field label="Address" value={h.address} onChangeText={(v) => setH({ ...h, address: v })} />
          <Field label="Specialties (comma-separated)" value={h.specialties} onChangeText={(v) => setH({ ...h, specialties: v })} />
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 20 }}><Switch value={emergency} onValueChange={setEmergency} /><T size={14}>24-hour emergency services</T></View>
          <Button title="Continue" onPress={() => setStep(2)} disabled={!facility || !h.email} />
        </>
      ) : (
        <>
          <Field label="First name" value={a.firstName} onChangeText={(v) => setA({ ...a, firstName: v })} />
          <Field label="Last name" value={a.lastName} onChangeText={(v) => setA({ ...a, lastName: v })} />
          <Field label="Work email" value={a.email} onChangeText={(v) => setA({ ...a, email: v })} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Password" value={a.password} onChangeText={(v) => setA({ ...a, password: v })} secureTextEntry hint="At least 10 characters with upper and lower case, a number and a symbol." />
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 20 }}><Switch value={terms} onValueChange={setTerms} /><T size={13} style={{ flex: 1 }}>I’m authorised to register this hospital and accept the terms and data-processing agreement.</T></View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button title="Back" variant="secondary" onPress={() => setStep(1)} />
            <Button title="Create account" style={{ flex: 1 }} loading={busy} disabled={!terms} onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                await authService.registerHospital({
                  hospital: { facilityCode: facility!.facilityCode, email: h.email, phone: h.phone || undefined, address: h.address || undefined, specialties: h.specialties.split(',').map((x) => x.trim()).filter(Boolean), emergencyServices: emergency },
                  admin: a,
                  acceptTerms: true,
                });
                router.replace({ pathname: '/verify-email', params: { email: a.email } });
              } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
            }} />
          </View>
        </>
      )}
    </Screen>
  );
}

export function VerifyEmail() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  return (
    <Screen>
      <H1>{t('auth.verifyTitle')}</H1>
      <Sub>{email ? t('auth.verifySubtitle', { email }) : ''}</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {note && <T size={13} color={colors.muted} style={{ marginBottom: 10 }}>{note}</T>}
      {!params.email && <Field label={t('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />}
      <Field label={t('auth.code')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" />
      <Pressable onPress={async () => { await authService.resendVerification(email).catch(() => undefined); setNote(t('auth.resent')); }}><T style={{ textDecorationLine: 'underline', marginBottom: 20 }}>{t('auth.resend')}</T></Pressable>
      <View style={{ flex: 1 }} />
      <Button title={t('auth.verify')} loading={busy} onPress={async () => {
        setBusy(true);
        setError(null);
        try { await authService.verifyEmail(email, code); router.replace('/login'); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

export function Forgot() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Screen>
      <H1>{t('auth.forgotTitle')}</H1><Sub>{t('auth.forgotSubtitle')}</Sub>
      <Field label={t('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Button title={t('auth.sendCode')} loading={busy} onPress={async () => { setBusy(true); await authService.forgotPassword(email).catch(() => undefined); setBusy(false); router.push({ pathname: '/reset', params: { email } }); }} />
    </Screen>
  );
}

export function Reset() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string }>();
  const [f, setF] = useState({ email: params.email ?? '', code: '', newPassword: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Screen>
      <H1>{t('auth.resetTitle')}</H1>
      {error && <ErrorText error={new Error(error)} />}
      <Field label={t('common.email')} value={f.email} onChangeText={(v) => setF({ ...f, email: v })} autoCapitalize="none" />
      <Field label={t('auth.code')} value={f.code} onChangeText={(v) => setF({ ...f, code: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={6} />
      <Field label={t('auth.newPassword')} value={f.newPassword} onChangeText={(v) => setF({ ...f, newPassword: v })} secureTextEntry hint={t('auth.passwordHint')} />
      <Button title={t('common.save')} loading={busy} onPress={async () => {
        setBusy(true);
        try { await authService.resetPassword(f); router.replace('/login'); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

/** Hospital invitations. New people create an account; doctors already on SmartDoc sign in and join with the same account. */
export function AcceptInvite() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  const { user, reloadUser } = useAuth();
  const invite = useQuery({ queryKey: keys.invite(token), queryFn: () => authService.invite(token), retry: false });
  const [f, setF] = useState({ password: '', phone: '', mdcnLicenseNumber: '', specialty: '' });
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (invite.isLoading) return <Loader />;
  if (invite.isError || !invite.data) return <Screen><H1>Invitation not found</H1><Sub>This link has expired or was already used. Ask the hospital for a new one.</Sub></Screen>;
  const info = invite.data;
  const doctor = info.role === 'DOCTOR';
  const as = doctor ? 'a doctor' : 'a hospital administrator';

  if (info.accountExists) {
    const me = user?.email?.toLowerCase() === info.email.toLowerCase();
    return (
      <Screen>
        <H1>Join {info.hospitalName}</H1>
        <Sub>{info.hospitalName} invited {info.email} to join as {as}. You already have a SmartDoc account, so you keep it and add this hospital.</Sub>
        {error && <ErrorText error={new Error(error)} />}
        {me ? (
          <>
            <T size={14} style={{ marginBottom: 4 }}>• You keep your other hospitals and your licence check.</T>
            <T size={14} style={{ marginBottom: 20 }}>• {info.hospitalName} can end your access at any time, and you can leave it from your profile.</T>
            <Button title={`Join ${info.hospitalName}`} loading={busy} onPress={async () => {
              setBusy(true);
              try { const r = await authService.joinInvite(token); await reloadUser(); Alert.alert('', `You joined ${r.hospitalName}.`); router.replace('/home'); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
            }} />
          </>
        ) : (
          <>
            <T size={14} style={{ marginBottom: 20 }}>{user ? `You're signed in as ${user.email}. Sign out, then sign in as ${info.email} to accept.` : `Sign in as ${info.email} to accept.`}</T>
            {!user && <Button title="Sign in to accept" onPress={() => router.push({ pathname: '/login', params: { next: `/invite/${token}` } })} />}
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <H1>Join {info.hospitalName}</H1>
      <Sub>Setting up {info.email} as {as}.</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {doctor && <Field label="MDCN licence number" value={f.mdcnLicenseNumber} onChangeText={(v) => setF({ ...f, mdcnLicenseNumber: v })} hint="Checked by your hospital before you can see patients." />}
      {doctor && <Field label="Specialty (optional)" value={f.specialty} onChangeText={(v) => setF({ ...f, specialty: v })} />}
      <Field label="Phone (urgent case alerts)" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
      <Field label="Password" value={f.password} onChangeText={(v) => setF({ ...f, password: v })} secureTextEntry hint="At least 10 characters with upper and lower case, a number and a symbol." />
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 20 }}><Switch value={terms} onValueChange={setTerms} /><T size={13} style={{ flex: 1 }}>I accept the terms and patient-confidentiality obligations.</T></View>
      <Button title="Create account" loading={busy} disabled={!terms} onPress={async () => {
        setBusy(true);
        try {
          await authService.acceptInvite(token, { password: f.password, phone: f.phone || undefined, mdcnLicenseNumber: doctor ? f.mdcnLicenseNumber : undefined, specialty: f.specialty || undefined, acceptTerms: true });
          Alert.alert('', 'Account created. Sign in to continue — we recommend turning on two-step verification.');
          router.replace('/login');
        } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

/** Two-step verification: recommended for everyone; required only where the organisation's policy says so. */
export function MfaSetup() {
  const { applySession, signOut, mfaSetupRequired } = useAuth();
  const [setup, setSetup] = useState<{ otpauthUrl: string; secret: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { mfaService.setup().then(setSetup, (e: unknown) => setError(errorMessage(e))); }, []);

  if (codes) {
    return (
      <Screen>
        <H1>Save your recovery codes</H1>
        <Sub>Two-step verification is on.</Sub>
        <RecoveryCodes codes={codes} onDone={() => router.replace('/home')} doneLabel="Continue to SmartDoc" />
      </Screen>
    );
  }
  return (
    <Screen>
      <H1>Turn on two-step verification</H1>
      <Sub>{mfaSetupRequired ? 'Your organisation requires two-step verification for your role.' : 'Recommended: even if someone learns your password, they can’t sign in without your phone.'}</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {!setup ? <Loader /> : (
        <>
          <AuthenticatorEnrol otpauthUrl={setup.otpauthUrl} secret={setup.secret} />
          <Field label="6-digit code from the app" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" />
          <Button title="Turn on" loading={busy} disabled={code.length !== 6} onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              const r = await mfaService.enable(code);
              await applySession(r as unknown as SessionPayload);
              setCodes(r.recoveryCodes);
            } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
          }} />
          {mfaSetupRequired
            ? <Button title="Sign out" variant="ghost" onPress={() => void signOut().then(() => router.replace('/'))} style={{ marginTop: 8 }} />
            : <Button title="Not now" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={{ marginTop: 8 }} />}
        </>
      )}
    </Screen>
  );
}
