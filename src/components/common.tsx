import { useEffect, useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '../api/errors';
import type { EncounterSummary } from '../types/api';
import { StatusPill, T, TriagePill, colors, timeAgo } from '../ui';

/** Show an API error the way every screen does. */
export const errAlert = (e: unknown) => Alert.alert('', errorMessage(e));

export function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** A row of choice chips (filters, tabs within a screen). */
export function Chips<V extends string>({ value, onChange, items }: { value: V; onChange: (v: V) => void; items: { value: V; label: string }[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 10 }}>
      {items.map((i) => (
        <Pressable key={i.value} accessibilityRole="button" accessibilityState={{ selected: value === i.value }} onPress={() => onChange(i.value)} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: value === i.value ? colors.ink : colors.surface }}>
          <T size={13} color={value === i.value ? colors.white : colors.ink}>{i.label}</T>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Bottom sheet used for confirmations and short forms. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 18 }}>
            <T weight="bold" size={18} style={{ flex: 1 }}>{title}</T>
            <Pressable accessibilityRole="button" onPress={onClose} accessibilityLabel="Close" hitSlop={12}><T size={22}>×</T></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A warning box listing exactly what an irreversible action will do. */
export function Consequences({ title, items, tone = 'red' }: { title?: string; items: (string | false | null | undefined)[]; tone?: 'red' | 'gray' }) {
  return (
    <View style={{ backgroundColor: tone === 'red' ? colors.redBg : colors.surface, padding: 12, borderRadius: 10, marginBottom: 14 }}>
      {title && <T weight="bold" size={14} color={tone === 'red' ? colors.red : colors.ink} style={{ marginBottom: 4 }}>{title}</T>}
      {items.filter(Boolean).map((x, i) => <T key={i} size={13} color={tone === 'red' ? '#7a271a' : colors.ink}>• {x}</T>)}
    </View>
  );
}

export function SectionTitle({ children, style }: { children: ReactNode; style?: object }) {
  return <T weight="bold" size={18} style={[{ marginTop: 20, marginBottom: 8 }, style]}>{children}</T>;
}

export function Row({ label, value, onPress, danger }: { label: string; value?: string; onPress?: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line, gap: 8 }}>
      <T style={{ flex: 1 }} color={danger ? colors.red : colors.ink}>{label}</T>
      {value ? <T size={13} color={colors.muted}>{value}</T> : null}
      {onPress ? <T color={colors.muted}>›</T> : null}
    </Pressable>
  );
}

export function EncounterRow({ e, asDoctor }: { e: EncounterSummary; asDoctor?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/consultation/${e.id}`)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <T weight="bold" numberOfLines={1}>{asDoctor ? `${e.patient.firstName} ${e.patient.lastName}` : e.title}</T>
        <T size={13} color={colors.muted} numberOfLines={1}>{e.chiefComplaint ?? '—'}</T>
        <T size={11} color={colors.muted}>{timeAgo(e.lastMessageAt ?? e.createdAt)}</T>
      </View>
      <View style={{ gap: 4, alignItems: 'flex-end' }}><StatusPill status={e.status} /><TriagePill level={e.triageLevel} /></View>
    </Pressable>
  );
}

/** Back link for stack screens. */
export function BackLink({ label = 'Back' }: { label?: string }) {
  return <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={{ marginBottom: 10 }} accessibilityRole="button"><T size={14} style={{ textDecorationLine: 'underline' }}>← {label}</T></Pressable>;
}
