import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { en } from './en';
import { pcm, yo, ha, ig } from './nigerian';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'pcm', label: 'Pidgin' },
  { code: 'yo', label: 'Yorùbá' },
  { code: 'ha', label: 'Hausa' },
  { code: 'ig', label: 'Igbo' },
] as const;

const device = getLocales()[0]?.languageCode ?? 'en';

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, pcm: { translation: pcm }, yo: { translation: yo }, ha: { translation: ha }, ig: { translation: ig } },
  lng: ['yo', 'ha', 'ig'].includes(device) ? device : 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
