import { useState } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { encountersService } from '../services/care.service';
import { keys } from '../hooks/keys';
import { useAuth } from '../auth/AuthContext';
import { T, colors } from '../ui';

const CHAT_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'pcm', label: 'Pidgin' },
  { code: 'yo', label: 'Yorùbá' },
  { code: 'ha', label: 'Hausa' },
  { code: 'ig', label: 'Igbo' },
] as const;
type Lang = (typeof CHAT_LANGUAGES)[number]['code'];

/**
 * The language the assistant replies in, chosen inside the chat. Only the conversation changes: the app's screens
 * stay in English. The choice is also the default for the patient's next consultation.
 */
export function ChatLanguage({ encounterId, value }: { encounterId: string; value: Lang }) {
  const qc = useQueryClient();
  const { reloadUser } = useAuth();
  const [open, setOpen] = useState(false);
  const current = CHAT_LANGUAGES.find((l) => l.code === value) ?? CHAT_LANGUAGES[0];

  const choose = async (language: Lang) => {
    setOpen(false);
    if (language === value) return;
    try {
      await encountersService.setLanguage(encounterId, language);
      await qc.invalidateQueries({ queryKey: keys.encounter(encounterId) });
      void reloadUser();
    } catch (e) {
      Alert.alert('Language', e instanceof Error ? e.message : 'Could not change the language');
    }
  };

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.surface }} accessibilityLabel={`Assistant replies in ${current.label}. Change`}>
        <T size={13}>{current.label} ▾</T>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'flex-end' }} onPress={() => setOpen(false)}>
          <View style={{ backgroundColor: colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 32 }}>
            <T weight="bold" size={17} style={{ marginBottom: 4 }}>The assistant replies in</T>
            <T size={13} color={colors.muted} style={{ marginBottom: 12 }}>Only the conversation changes. You can also just write in your language.</T>
            {CHAT_LANGUAGES.map((l) => (
              <Pressable key={l.code} onPress={() => void choose(l.code)} style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.line, flexDirection: 'row', justifyContent: 'space-between' }}>
                <T weight={l.code === value ? 'bold' : 'regular'}>{l.label}</T>
                {l.code === value ? <T>✓</T> : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
