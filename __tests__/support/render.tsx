import { renderRouter, screen } from 'expo-router/testing-library';
import { act, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { clearSession } from '../../src/api/http';
import { queryClient } from '../../src/queryClient';
import type { Me } from '../../src/types/api';
import { respond } from './api';
import { secureItems } from './native';

/**
 * Open the real app (every screen under app/, with real navigation) at `path`. Pass `user` to be signed in: the app
 * finds a refresh token in secure storage on launch and restores the session, as it does on a phone.
 */
export async function renderApp(path: string, opts: { user?: Me; mfaSetupRequired?: boolean; storedRefreshToken?: string } = {}) {
  await clearSession();
  queryClient.clear();
  if (opts.storedRefreshToken) secureItems.set('sd.refresh', opts.storedRefreshToken);
  if (opts.user) {
    secureItems.set('sd.refresh', 'test-refresh-token');
    respond('post', '/api/v1/auth/refresh', { accessToken: 'test-access-token', refreshToken: 'test-refresh-token-2', expiresIn: 900, mfaSetupRequired: !!opts.mfaSetupRequired, user: opts.user });
    respond('get', '/api/v1/me', opts.user);
  }
  // Background requests signed-in screens make.
  respond('get', '/api/v1/me/notifications', { unreadCount: 0, items: [] });
  respond('get', '/api/v1/auth/options', { google: false, apple: false, phone: true, whatsappNumber: null });
  respond('post', '/api/v1/me/devices', { ok: true });
  const view = await renderRouter('./app', { initialUrl: path });
  return { ...view, screen };
}

/** expo-router's test renderer runs on Jest's fake timers. */
const fakeTimers = () => typeof (setTimeout as unknown as { clock?: unknown }).clock !== 'undefined' || jest.isMockFunction(setTimeout);

/** Let pending promises, effects and short timers settle (advancing fake time when it is in use). */
export const settle = (ms = 100) =>
  act(async () => {
    if (fakeTimers()) await jest.advanceTimersByTimeAsync(ms);
    else await new Promise((r) => setTimeout(r, ms));
  });

/**
 * Open the app signed in, as a phone does (it starts at Home once the session is restored), then go to `path`.
 * Role-only tabs are only built once the app knows who is signed in, so this is how people reach them too.
 */
export async function openAs(user: Me, path: string, opts: { mfaSetupRequired?: boolean } = {}) {
  const view = await renderApp('/', { user, ...opts });
  await waitFor(() => expect(screen).toHavePathname('/home'));
  if (path !== '/home') {
    await act(async () => router.push(path as never));
    await waitFor(() => expect(screen).toHavePathname(path.split('?')[0]!.replace('/(tabs)', '')));
  }
  await settle();
  return view;
}
