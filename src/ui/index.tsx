import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle, type StyleProp, type TextStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { TriageLevel } from '../types/api';

/** Same design tokens as the web app (Neue Montreal, black/white, #fbfbfb surfaces). */
export const colors = {
  ink: '#0a0a0a', muted: '#6b6b6b', line: '#e7e7e7', surface: '#fbfbfb', white: '#ffffff',
  red: '#d92d20', redBg: '#fef3f2', orange: '#f79009', yellow: '#eaaa08', green: '#12b76a',
};
export const font = { regular: 'NeueMontreal-Regular', medium: 'NeueMontreal-Medium', bold: 'NeueMontreal-Bold' };

export function T({ children, style, weight = 'regular', size = 15, color = colors.ink, numberOfLines, onPress, selectable }: { children: ReactNode; style?: StyleProp<TextStyle>; weight?: keyof typeof font; size?: number; color?: string; numberOfLines?: number; onPress?: () => void; selectable?: boolean }) {
  return <Text numberOfLines={numberOfLines} onPress={onPress} selectable={selectable} suppressHighlighting style={[{ fontFamily: font[weight], fontSize: size, color, lineHeight: size * 1.4 }, style]}>{children}</Text>;
}

export function Screen({ children, scroll = true, padded = true, edges }: { children: ReactNode; scroll?: boolean; padded?: boolean; edges?: ('top' | 'bottom')[] }) {
  const body = <View style={[{ flex: 1 }, padded && { paddingHorizontal: 20, paddingVertical: 16 }]}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.white }} edges={edges ?? ['top']}>
      {scroll ? <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">{body}</ScrollView> : body}
    </SafeAreaView>
  );
}

export function Button({ title, onPress, variant = 'primary', loading, disabled, style, icon }: { title: string; onPress?: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; icon?: ReactNode }) {
  const bg = variant === 'primary' ? colors.ink : variant === 'danger' ? colors.red : variant === 'ghost' ? 'transparent' : colors.white;
  const fg = variant === 'primary' || variant === 'danger' ? colors.white : colors.ink;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderWidth: variant === 'secondary' ? 1 : 0 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{icon}<T weight="medium" color={fg}>{title}</T></View>}
    </Pressable>
  );
}

export function Field({ label, error, hint, ...input }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <T weight="medium" size={14} style={{ marginBottom: 6 }}>{label}</T>
      <TextInput placeholderTextColor={colors.muted} {...input} accessibilityLabel={label || input.accessibilityLabel || input.placeholder} style={[s.input, error ? { borderColor: colors.red } : null, input.multiline ? { minHeight: 88, textAlignVertical: 'top' } : null]} />
      {hint && !error ? <T size={12} color={colors.muted} style={{ marginTop: 4 }}>{hint}</T> : null}
      {error ? <T size={12} color={colors.red} style={{ marginTop: 4 }}>{error}</T> : null}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress) return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }, style]}>{children}</Pressable>;
  return <View style={[s.card, style]}>{children}</View>;
}

export function Pill({ label, tone = 'gray' }: { label: string; tone?: 'gray' | 'green' | 'orange' | 'red' | 'yellow' }) {
  const c = { gray: '#9a9a9a', green: colors.green, orange: colors.orange, red: colors.red, yellow: colors.yellow }[tone];
  return <View style={[s.pill, { borderColor: c }]}><T size={11} weight="medium" color={tone === 'gray' ? colors.muted : c}>{label}</T></View>;
}

export function TriagePill({ level }: { level: TriageLevel | null | undefined }) {
  const { t } = useTranslation();
  if (!level) return null;
  return <Pill label={t(`triage.${level}`)} tone={level === 'RED' ? 'red' : level === 'ORANGE' ? 'orange' : level === 'YELLOW' ? 'yellow' : 'green'} />;
}
export function StatusPill({ status }: { status: string }) {
  const { t } = useTranslation();
  return <Pill label={t(`status.${status}`)} tone={status === 'WITH_DOCTOR' ? 'green' : status === 'AWAITING_DOCTOR' || status === 'AWAITING_PAYMENT' ? 'orange' : 'gray'} />;
}

export const Loader = () => <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 }}><ActivityIndicator color={colors.ink} /></View>;
export const Empty = ({ text }: { text: string }) => <View style={[s.card, { alignItems: 'center', padding: 24 }]}><T color={colors.muted} style={{ textAlign: 'center' }}>{text}</T></View>;
export const ErrorText = ({ error }: { error: unknown }) => <View style={{ backgroundColor: colors.redBg, padding: 12, borderRadius: 8, marginBottom: 12 }}><T color={colors.red} size={14}>{error instanceof Error ? error.message : String(error)}</T></View>;
export const H1 = ({ children }: { children: ReactNode }) => <T weight="bold" size={24} style={{ marginBottom: 4 }}>{children}</T>;
export const Sub = ({ children }: { children: ReactNode }) => <T color={colors.muted} size={14} style={{ marginBottom: 20 }}>{children}</T>;

export const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG')}`;
export const timeAgo = (iso: string) => {
  const sec = (Date.now() - new Date(iso).getTime()) / 1000;
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
};
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });

const s = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 8, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderColor: colors.line },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, fontFamily: font.regular, color: colors.ink, backgroundColor: colors.white },
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: 16 },
  pill: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'flex-start' },
});
