import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as AppleAuthentication from 'expo-apple-authentication';
import type { SessionPayload } from '../api/http';
import { ApiError, errorMessage } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { authService } from '../services/auth.service';
import { Button, ErrorText, Field, H1, Screen, Sub, T, colors } from '../ui';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE = {
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
};
/** The Google client id this platform needs (the provider throws without it). */
const googleReady = Platform.OS === 'ios' ? !!GOOGLE.iosClientId : Platform.OS === 'android' ? !!GOOGLE.androidClientId : !!GOOGLE.webClientId;

type SignInResult = { mfaRequired: true; mfaToken: string } | ({ mfaRequired: false } & SessionPayload);

function useFinish() {
  const { applySession } = useAuth();
  return async (r: SignInResult) => {
    if (r.mfaRequired) return router.replace({ pathname: '/login', params: { mfaToken: r.mfaToken } });
    await applySession(r);
    router.replace(r.mfaSetupRequired ? '/mfa-setup' : '/home');
  };
}

export const useSignInOptions = () => useQuery({ queryKey: ['sign-in-options'], queryFn: authService.options, staleTime: 10 * 60_000 });

/** Sign in or sign up with Google/Apple. New accounts confirm the terms first. */
function useSocial(setError: (e: string | null) => void) {
  const finish = useFinish();
  return async function signIn(provider: 'google' | 'apple', idToken: string, extra: { firstName?: string; lastName?: string } = {}) {
    setError(null);
    try {
      await finish((await authService.social(provider, { idToken, ...extra })) as SignInResult);
    } catch (e) {
      if (e instanceof ApiError && (e.details as { code?: string } | undefined)?.code === 'TERMS_REQUIRED') {
        Alert.alert('Create your SmartDoc account', 'By continuing you agree to the terms of use and the privacy notice (smartdoc.ng/terms and smartdoc.ng/privacy), including SmartDoc keeping your health information securely.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'I agree', onPress: () => void authService.social(provider, { idToken, acceptTerms: true, ...extra }).then((r) => finish(r as SignInResult)).catch((err: unknown) => setError(errorMessage(err))) },
        ]);
      } else setError(errorMessage(e));
    }
  };
}

function GoogleButton({ onToken }: { onToken: (idToken: string) => void }) {
  const [request, response, prompt] = Google.useIdTokenAuthRequest({ clientId: GOOGLE.webClientId, iosClientId: GOOGLE.iosClientId, androidClientId: GOOGLE.androidClientId });
  useEffect(() => {
    if (response?.type === 'success' && response.params.id_token) onToken(response.params.id_token);
  }, [response, onToken]);
  return <Button title="Continue with Google" variant="secondary" disabled={!request} onPress={() => void prompt()} />;
}

/** Google, Apple (iPhone), phone number, and WhatsApp: for patients. */
export function SignInAlternatives() {
  const options = useSignInOptions();
  const [error, setError] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const social = useSocial(setError);
  useEffect(() => {
    if (Platform.OS === 'ios') void AppleAuthentication.isAvailableAsync().then(setAppleAvailable);
  }, []);

  const apple = async () => {
    try {
      const c = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL] });
      if (c.identityToken) await social('apple', c.identityToken, { firstName: c.fullName?.givenName ?? undefined, lastName: c.fullName?.familyName ?? undefined });
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED') setError(errorMessage(e));
    }
  };

  const wa = options.data?.whatsappNumber?.replace(/\D/g, '');
  return (
    <View style={{ gap: 10, marginTop: 16 }}>
      <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>or</T>
      {error && <ErrorText error={new Error(error)} />}
      {options.data?.google && googleReady && <GoogleButton onToken={(t) => void social('google', t)} />}
      {options.data?.apple && appleAvailable && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={24}
          style={{ height: 48 }}
          onPress={() => void apple()}
        />
      )}
      <Button title="Continue with your phone number" variant="secondary" onPress={() => router.push('/login-phone')} />
      {wa && <Button title="Chat with SmartDoc on WhatsApp" variant="ghost" onPress={() => void Linking.openURL(`https://wa.me/${wa}?text=${encodeURIComponent('Hi SmartDoc')}`)} />}
      <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>For patients. Doctors and hospitals sign in with email and password.</T>
    </View>
  );
}

/** A code to your phone: on WhatsApp if you use SmartDoc there, otherwise by SMS. */
export function PhoneSignIn() {
  const finish = useFinish();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!sent) setSent((await authService.phoneStart(phone.trim())).message);
      else await finish((await authService.phoneVerify(phone.trim(), code.trim())) as SignInResult);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <H1>{sent ? 'Enter your code' : 'Sign in with your phone'}</H1>
      <Sub>{sent ?? 'Use the number you chat with SmartDoc on WhatsApp, or the one on your account.'}</Sub>
      {error && <ErrorText error={new Error(error)} />}
      {!sent ? (
        <Field label="Phone number" value={phone} onChangeText={(v) => setPhone(v.replace(/[^\d+]/g, ''))} keyboardType="phone-pad" autoComplete="tel" placeholder="0803 123 4567" autoFocus />
      ) : (
        <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoFocus />
      )}
      <View style={{ flex: 1 }} />
      <Button title={sent ? 'Sign in' : 'Send code'} loading={busy} onPress={() => void submit()} />
      {sent && (
        <Pressable accessibilityRole="button" onPress={() => { setSent(null); setCode(''); }} style={{ padding: 14 }}>
          <T size={13} style={{ textAlign: 'center', textDecorationLine: 'underline' }}>Use a different number</T>
        </Pressable>
      )}
    </Screen>
  );
}
