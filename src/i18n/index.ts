import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en';
import { pcm, yo, ha, ig } from './nigerian';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'pcm', label: 'Pidgin' },
  { code: 'yo', label: 'Yorùbá' },
  { code: 'ha', label: 'Hausa' },
  { code: 'ig', label: 'Igbo' },
] as const;

// The app's screens are in English for everyone. The five languages are for the conversation with the assistant
// (in the chat and on WhatsApp): the assistant detects the language of each message and replies in it.

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, pcm: { translation: pcm }, yo: { translation: yo }, ha: { translation: ha }, ig: { translation: ig } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
