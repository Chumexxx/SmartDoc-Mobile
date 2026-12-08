/** Phone-side helpers: reading replies aloud, push registration and error-report scrubbing. */
import { speak, stopSpeaking, NoVoiceError } from '../src/screens/speech';

// The real SDK ships native code and ES modules Jest can't load; the scrubbing logic is what is under test here.
jest.mock('@sentry/react-native', () => ({ init: jest.fn(), setUser: jest.fn(), captureException: jest.fn(), wrap: <T>(c: T) => c }));
import { API, respond } from './support/api';
import { media } from './support/native';
import { registerForPush, unregisterPush } from '../src/push';

describe('reading replies aloud', () => {
  it('uses SmartDoc’s natural Nigerian voice when the server has one', async () => {
    respond('post', '/api/v1/encounters/:id/messages/:messageId/speech', { url: `${API}/audio/1.mp3` });
    const done = speak('e-1', 'm-1', 'How you dey?', 'pcm');
    while (!media.played.length) await new Promise((r) => setTimeout(r, 10));
    stopSpeaking(); // the person taps stop while it plays
    await done;
    expect(media.played).toEqual([`${API}/audio/1.mp3`]);
  });

  it('falls back to the phone’s own voice, without markdown symbols', async () => {
    respond('post', '/api/v1/encounters/:id/messages/:messageId/speech', { error: { code: 'SPEECH_UNAVAILABLE', message: 'No voice' } }, 503);
    await speak('e-1', 'm-1', '**Drink** plenty of [water](https://x) _today_', 'en');
    expect(media.spoken).toEqual(['Drink plenty of water today']);
  });

  it('won’t read Yoruba with an English voice', async () => {
    respond('post', '/api/v1/encounters/:id/messages/:messageId/speech', { error: { code: 'SPEECH_UNAVAILABLE', message: 'No voice' } }, 503);
    await expect(speak('e-1', 'm-1', 'Ẹ kú àárọ̀', 'yo')).rejects.toBeInstanceOf(NoVoiceError);
    expect(media.spoken).toEqual([]);
  });

  it('other errors are passed on', async () => {
    respond('post', '/api/v1/encounters/:id/messages/:messageId/speech', { error: { code: 'FORBIDDEN', message: 'Not your consultation' } }, 403);
    await expect(speak('e-1', 'm-1', 'Hi', 'en')).rejects.toThrow('Not your consultation');
  });
});

describe('push notifications', () => {
  it('asks permission, then registers this phone with SmartDoc; signing out unregisters it', async () => {
    media.isDevice = true;
    const reg = respond('post', '/api/v1/me/devices', { ok: true });
    const unreg = respond('delete', '/api/v1/me/devices/:token', null, 204);
    await registerForPush();
    expect(reg[0]?.body).toMatchObject({ token: 'ExponentPushToken[test]' });
    await unregisterPush();
    expect(unreg).toHaveLength(1);
    await unregisterPush(); // nothing left to remove
    expect(unreg).toHaveLength(1);
  });

  it('does nothing if permission is refused, or on a simulator', async () => {
    const reg = respond('post', '/api/v1/me/devices', { ok: true });
    media.isDevice = true;
    media.notificationsAllowed = false;
    await registerForPush();
    media.isDevice = false;
    media.notificationsAllowed = true;
    await registerForPush();
    expect(reg).toHaveLength(0);
  });
});

describe('error reports', () => {
  const { scrubEvent, scrubBreadcrumb } = jest.requireActual<typeof import('../src/monitoring/sentry')>('../src/monitoring/sentry');

  it('drop bodies, cookies and query strings, and identify the user by id and role only', () => {
    const e = scrubEvent({ type: undefined, request: { url: 'https://api.smartdoc.ng/files/1?sig=abc', data: { text: 'chest pain' }, cookies: { a: 'b' }, query_string: 'sig=abc' }, user: { id: 'u-1', email: 'ada@test.ng', role: 'PATIENT' } });
    expect(e.request).toEqual({ url: 'https://api.smartdoc.ng/files/1' });
    expect(e.user).toEqual({ id: 'u-1', role: 'PATIENT' });
  });

  it('never send console output; keep only the path of URLs', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'patient said…' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'navigation', data: { from: '/consultation/1?x=1', to: '/home#top' } })?.data).toEqual({ from: '/consultation/1', to: '/home' });
  });

  it('report nothing when no DSN is configured', () => {
    const real = jest.requireActual<typeof import('../src/monitoring/sentry')>('../src/monitoring/sentry');
    expect(() => {
      real.initMonitoring();
      real.setMonitoringUser({ id: 'u', role: 'PATIENT' });
      real.reportError(new Error('x'));
    }).not.toThrow();
    const C = () => null;
    expect(real.wrapRoot(C)).toBe(C);
  });
});
