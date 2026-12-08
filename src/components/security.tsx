import { useState } from 'react';
import { Linking, Pressable, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Button, Field, T, colors } from '../ui';

export interface Reauth { password: string; code?: string; recoveryCode?: string }

/** Password plus (when two-step is on) an authenticator code or a recovery code, for sensitive changes. */
export function useReauth() {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const value: Reauth = { password, code: !useRecovery && code ? code.trim() : undefined, recoveryCode: useRecovery && code ? code.trim() : undefined };
  return { value, password, setPassword, code, setCode, useRecovery, setUseRecovery, reset: () => { setPassword(''); setCode(''); setUseRecovery(false); } };
}
export const reauthReady = (r: Reauth, needsSecondFactor: boolean) => !!r.password && (!needsSecondFactor || !!r.code || !!r.recoveryCode);

export function ReauthFields({ state, needsSecondFactor }: { state: ReturnType<typeof useReauth>; needsSecondFactor: boolean }) {
  return (
    <>
      <Field label="Your password" value={state.password} onChangeText={state.setPassword} secureTextEntry autoComplete="current-password" textContentType="password" />
      {needsSecondFactor && (
        <>
          <Field
            label={state.useRecovery ? 'Recovery code' : 'Code from your authenticator app'}
            value={state.code}
            onChangeText={(v) => state.setCode(state.useRecovery ? v.toUpperCase() : v.replace(/\D/g, ''))}
            keyboardType={state.useRecovery ? 'default' : 'number-pad'}
            autoCapitalize="characters"
            maxLength={state.useRecovery ? 11 : 6}
            placeholder={state.useRecovery ? 'XXXXX-XXXXX' : '123456'}
            textContentType="oneTimeCode"
          />
          <Pressable accessibilityRole="button" onPress={() => { state.setUseRecovery(!state.useRecovery); state.setCode(''); }} style={{ marginTop: -6, marginBottom: 14 }}>
            <T size={13} style={{ textDecorationLine: 'underline' }}>{state.useRecovery ? 'Use my authenticator app instead' : 'Lost your phone? Use a recovery code'}</T>
          </Pressable>
        </>
      )}
    </>
  );
}

/**
 * Freshly issued recovery codes, shown once. Sharing opens the system sheet so they can be saved to a
 * password manager or notes; the person must confirm before continuing.
 */
export function RecoveryCodes({ codes, onDone, doneLabel = 'Continue' }: { codes: string[]; onDone: () => void; doneLabel?: string }) {
  const [saved, setSaved] = useState(false);
  const save = async () => {
    const r = await Share.share({ title: 'SmartDoc recovery codes', message: `SmartDoc recovery codes (each works once):\n\n${codes.join('\n')}` });
    if (r.action !== Share.dismissedAction) setSaved(true);
  };
  return (
    <View>
      <T size={14} style={{ marginBottom: 10 }}>If you lose your phone, sign in with one of these instead of an app code. <T size={14} weight="bold">Each works once, and you won't see them again.</T></T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 12 }}>
        {codes.map((c) => <T key={c} style={{ width: '50%', fontVariant: ['tabular-nums'], letterSpacing: 1, paddingVertical: 4 }} selectable>{c}</T>)}
      </View>
      <Button title="Save or share the codes" variant="secondary" onPress={() => void save()} style={{ marginBottom: 10 }} />
      <Pressable onPress={() => setSaved(!saved)} accessibilityRole="checkbox" accessibilityState={{ checked: saved }} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 14 }}>
        <View style={{ width: 22, height: 22, borderRadius: 4, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: saved ? colors.ink : colors.white, alignItems: 'center', justifyContent: 'center' }}>{saved && <T color={colors.white} size={13}>✓</T>}</View>
        <T size={14} style={{ flex: 1 }}>I have stored these codes somewhere safe</T>
      </Pressable>
      <Button title={doneLabel} disabled={!saved} onPress={onDone} />
    </View>
  );
}

/** Add SmartDoc to an authenticator app: open the app directly, or scan / type the key on another device. */
export function AuthenticatorEnrol({ otpauthUrl, secret }: { otpauthUrl: string; secret: string }) {
  return (
    <>
      <T size={14} style={{ marginBottom: 12 }}>Use an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).</T>
      <Button title="Open in my authenticator app" variant="secondary" onPress={() => void Linking.openURL(otpauthUrl)} style={{ marginBottom: 12 }} />
      <View style={{ alignItems: 'center', padding: 16, backgroundColor: colors.surface, borderRadius: 12, marginBottom: 8 }}><QRCode value={otpauthUrl} size={160} /></View>
      <T size={12} color={colors.muted} style={{ textAlign: 'center', marginBottom: 16 }} selectable>Or enter this key: {secret}</T>
    </>
  );
}
