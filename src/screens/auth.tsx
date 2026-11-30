import { useEffect, useState } from 'react';
import { Image, Linking, Modal, Pressable, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import QRCode from 'react-native-qrcode-svg';
import { api, ApiError, firstFieldError, unwrap, type SessionPayload } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button, ErrorText, Field, H1, Loader, Screen, Sub, T, colors } from '../ui';
import i18n, { LANGUAGES } from '../i18n';

const lang = () => (['en', 'pcm', 'yo', 'ha', 'ig'].includes(i18n.language) ? i18n.language : 'en') as 'en';
const errMsg = (e: unknown) => firstFieldError(e) ?? (e instanceof Error ? e.message : 'Something went wrong');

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
        </View>
      </Modal>
    </Screen>
  );
}

export function Login() {
  const { t } = useTranslation();
  const { applySession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async (s: SessionPayload) => {
    await applySession(s);
    router.replace(s.mfaSetupRequired ? '/mfa-setup' : '/home');
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mfaToken) return await finish(unwrap(await api.POST('/api/v1/auth/login/mfa', { body: { mfaToken, code } })) as SessionPayload);
      const r = unwrap(await api.POST('/api/v1/auth/login', { body: { email, password } }));
      if (r.mfaRequired) setMfaToken(r.mfaToken);
      else await finish(r as unknown as SessionPayload);
    } catch (e) {
      if (e instanceof ApiError && (e.details as { code?: string } | undefined)?.code === 'EMAIL_NOT_VERIFIED') {
        await api.POST('/api/v1/auth/verify-email/resend', { body: { email } });
        router.push({ pathname: '/verify-email', params: { email } });
        return;
      }
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <H1>{mfaToken ? t('auth.mfaTitle') : t('auth.loginTitle')}</H1>
      <Sub>{mfaToken ? t('auth.mfaSubtitle') : t('auth.loginSubtitle')}</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {mfaToken ? (
        <Field label={t('auth.code')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} autoFocus textContentType="oneTimeCode" />
      ) : (
        <>
          <Field label={t('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
          <Field label={t('common.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" />
          <Pressable onPress={() => router.push('/forgot')}><T size={14} style={{ textAlign: 'right', marginBottom: 20, textDecorationLine: 'underline' }}>{t('auth.forgot')}</T></Pressable>
        </>
      )}
      <View style={{ flex: 1 }} />
      <Button title={mfaToken ? t('auth.verify') : t('auth.login')} loading={busy} onPress={() => void submit()} />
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
          unwrap(await api.POST('/api/v1/auth/register/patient', { body: { ...f, phone: f.phone || undefined, preferredLanguage: lang(), acceptDataProcessing: true } }));
          router.replace({ pathname: '/verify-email', params: { email: f.email } });
        } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

export function RegisterHospital() {
  const [step, setStep] = useState(1);
  const [h, setH] = useState({ name: '', registrationNumber: '', email: '', phone: '', state: '', address: '', specialties: '' });
  const [emergency, setEmergency] = useState(false);
  const [a, setA] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen>
      <H1>{step === 1 ? 'Register your hospital' : 'Administrator account'}</H1>
      <Sub>Step {step} of 2 · Hospitals are reviewed before receiving patients.</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {step === 1 ? (
        <>
          <Field label="Hospital name" value={h.name} onChangeText={(v) => setH({ ...h, name: v })} />
          <Field label="Registration number" value={h.registrationNumber} onChangeText={(v) => setH({ ...h, registrationNumber: v })} />
          <Field label="Hospital email" value={h.email} onChangeText={(v) => setH({ ...h, email: v })} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Phone" value={h.phone} onChangeText={(v) => setH({ ...h, phone: v })} keyboardType="phone-pad" />
          <Field label="State" value={h.state} onChangeText={(v) => setH({ ...h, state: v })} />
          <Field label="Address" value={h.address} onChangeText={(v) => setH({ ...h, address: v })} />
          <Field label="Specialties (comma-separated)" value={h.specialties} onChangeText={(v) => setH({ ...h, specialties: v })} />
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 20 }}><Switch value={emergency} onValueChange={setEmergency} /><T size={14}>24-hour emergency services</T></View>
          <Button title="Continue" onPress={() => setStep(2)} disabled={!h.name || !h.registrationNumber || !h.email} />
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
                unwrap(await api.POST('/api/v1/auth/register/hospital', {
                  body: {
                    hospital: { name: h.name, registrationNumber: h.registrationNumber, email: h.email, phone: h.phone || undefined, state: h.state || undefined, address: h.address || undefined, specialties: h.specialties.split(',').map((x) => x.trim()).filter(Boolean), emergencyServices: emergency },
                    admin: a,
                    acceptTerms: true,
                  },
                }));
                router.replace({ pathname: '/verify-email', params: { email: a.email } });
              } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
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
      <Pressable onPress={async () => { await api.POST('/api/v1/auth/verify-email/resend', { body: { email } }); setNote(t('auth.resent')); }}><T style={{ textDecorationLine: 'underline', marginBottom: 20 }}>{t('auth.resend')}</T></Pressable>
      <View style={{ flex: 1 }} />
      <Button title={t('auth.verify')} loading={busy} onPress={async () => {
        setBusy(true);
        setError(null);
        try { unwrap(await api.POST('/api/v1/auth/verify-email', { body: { email, code } })); router.replace('/login'); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

export function Forgot() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  return (
    <Screen>
      <H1>{t('auth.forgotTitle')}</H1><Sub>{t('auth.forgotSubtitle')}</Sub>
      <Field label={t('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Button title={t('auth.sendCode')} onPress={async () => { await api.POST('/api/v1/auth/password/forgot', { body: { email } }); router.push({ pathname: '/reset', params: { email } }); }} />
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
        try { unwrap(await api.POST('/api/v1/auth/password/reset', { body: f })); router.replace('/login'); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

export function AcceptInvite() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  const [info, setInfo] = useState<{ email: string; role: string; hospitalName: string } | null>(null);
  const [missing, setMissing] = useState(false);
  const [f, setF] = useState({ password: '', phone: '', mdcnLicenseNumber: '', specialty: '' });
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api.GET('/api/v1/auth/invites/{token}', { params: { path: { token } } }).then((r) => (r.data ? setInfo(r.data) : setMissing(true)));
  }, [token]);
  if (missing) return <Screen><H1>Invitation not found</H1><Sub>This link has expired or was already used. Ask your hospital administrator for a new one.</Sub></Screen>;
  if (!info) return <Loader />;
  const doctor = info.role === 'DOCTOR';
  return (
    <Screen>
      <H1>Join {info.hospitalName}</H1>
      <Sub>Setting up {info.email}.</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {doctor && <Field label="MDCN licence number" value={f.mdcnLicenseNumber} onChangeText={(v) => setF({ ...f, mdcnLicenseNumber: v })} hint="Checked by your hospital before you can see patients." />}
      {doctor && <Field label="Specialty (optional)" value={f.specialty} onChangeText={(v) => setF({ ...f, specialty: v })} />}
      <Field label="Phone (urgent case alerts)" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
      <Field label="Password" value={f.password} onChangeText={(v) => setF({ ...f, password: v })} secureTextEntry hint="At least 10 characters with upper and lower case, a number and a symbol." />
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 20 }}><Switch value={terms} onValueChange={setTerms} /><T size={13} style={{ flex: 1 }}>I accept the terms and patient-confidentiality obligations.</T></View>
      <Button title="Create account" loading={busy} disabled={!terms} onPress={async () => {
        setBusy(true);
        try {
          unwrap(await api.POST('/api/v1/auth/invites/{token}/accept', { params: { path: { token } }, body: { password: f.password, phone: f.phone || undefined, mdcnLicenseNumber: doctor ? f.mdcnLicenseNumber : undefined, specialty: f.specialty || undefined, acceptTerms: true } }));
          router.replace('/login');
        } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}

export function MfaSetup() {
  const { applySession, signOut } = useAuth();
  const [setup, setSetup] = useState<{ otpauthUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api.POST('/api/v1/auth/mfa/setup').then((r) => (r.data ? setSetup(r.data) : setError('Could not start setup'))); }, []);
  return (
    <Screen>
      <H1>Protect your account</H1>
      <Sub>Two-step verification is required for anyone who can see patient records.</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {!setup ? <Loader /> : (
        <>
          <T size={14} style={{ marginBottom: 12 }}>1. Install an authenticator app.  2. Add this account (tap the button, or scan on another device).  3. Enter the 6-digit code.</T>
          <View style={{ alignItems: 'center', padding: 16, backgroundColor: colors.surface, borderRadius: 12, marginBottom: 12 }}><QRCode value={setup.otpauthUrl} size={160} /></View>
          <Button title="Open in authenticator app" variant="secondary" onPress={() => void Linking.openURL(setup.otpauthUrl)} style={{ marginBottom: 12 }} />
          <T size={12} color={colors.muted} style={{ textAlign: 'center', marginBottom: 16 }} >{setup.secret}</T>
          <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
          <Button title="Turn on" loading={busy} onPress={async () => {
            setBusy(true);
            try { await applySession(unwrap(await api.POST('/api/v1/auth/mfa/enable', { body: { code } })) as SessionPayload); router.replace('/home'); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
          }} />
          <Button title="Sign out" variant="ghost" onPress={() => void signOut().then(() => router.replace('/'))} style={{ marginTop: 8 }} />
        </>
      )}
    </Screen>
  );
}
