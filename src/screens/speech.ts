import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { ApiError } from '../api/errors';
import { encountersService } from '../services/care.service';

export type Lang = 'en' | 'pcm' | 'yo' | 'ha' | 'ig';

/** Language tags for the phone's own voices (used when SmartDoc's natural Nigerian voices are not switched on). */
const DEVICE_LANG: Record<Lang, string[]> = { en: ['en-NG', 'en-GB', 'en'], pcm: ['en-NG', 'en-GB', 'en'], yo: ['yo'], ha: ['ha'], ig: ['ig'] };

const plain = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

let player: AudioPlayer | null = null;

export function stopSpeaking() {
  player?.remove();
  player = null;
  void Speech.stop();
}

/** Neither SmartDoc nor the phone has a voice for this language. */
export class NoVoiceError extends Error {}

async function deviceLanguage(lang: Lang): Promise<string | null> {
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  for (const tag of DEVICE_LANG[lang]) {
    const v = voices.find((x) => x.language.toLowerCase().replace('_', '-').startsWith(tag.toLowerCase()));
    if (v) return v.language;
  }
  return null;
}

/**
 * Read a reply aloud: SmartDoc's natural Nigerian voice when the server has one, otherwise the phone's voice.
 * Resolves when playback ends or is stopped.
 */
export async function speak(encounterId: string, messageId: string, text: string, lang: Lang): Promise<void> {
  stopSpeaking();
  try {
    const { url } = await encountersService.speech(encounterId, messageId);
    await setAudioModeAsync({ playsInSilentMode: true });
    const p = createAudioPlayer({ uri: url });
    player = p;
    await new Promise<void>((resolve) => {
      const sub = p.addListener('playbackStatusUpdate', (s) => {
        if (s.didJustFinish) {
          sub.remove();
          resolve();
        }
      });
      p.play();
      // If stopped early (player removed), resolve on the next tick of the caller's state anyway.
      const check = setInterval(() => {
        if (player !== p) {
          clearInterval(check);
          resolve();
        }
      }, 500);
    });
    if (player === p) stopSpeaking();
    return;
  } catch (e) {
    if (!(e instanceof ApiError && e.code === 'SPEECH_UNAVAILABLE')) throw e;
  }
  const language = await deviceLanguage(lang);
  // An English voice reading Yoruba, Hausa or Igbo would be unintelligible, so don't pretend.
  if (!language && lang !== 'en' && lang !== 'pcm') throw new NoVoiceError();
  await new Promise<void>((resolve) => {
    Speech.speak(plain(text), { language: language ?? 'en', onDone: resolve, onStopped: resolve, onError: () => resolve() });
  });
}
