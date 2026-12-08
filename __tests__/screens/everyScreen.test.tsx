/**
 * Every screen in the app opens for the people it is meant for, with realistic data generated from the API
 * description, without crashing and without calling an API route that doesn't exist.
 */
import { act, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderApp, settle } from '../support/render';
import { useGeneratedApi } from '../support/api';
import { me } from '../support/factories';

type Role = 'PATIENT' | 'DOCTOR' | 'HOSPITAL' | 'ADMIN' | 'SUPER_ADMIN';
const ID = '00000000-0000-4000-8000-000000000001';

const signedIn: [string, Role[]][] = [
  ['/home', ['PATIENT', 'DOCTOR', 'HOSPITAL', 'ADMIN', 'SUPER_ADMIN']],
  ['/consultations', ['PATIENT', 'DOCTOR']],
  ['/appointments', ['PATIENT', 'DOCTOR']],
  ['/prescriptions', ['PATIENT']],
  ['/notifications', ['PATIENT', 'DOCTOR', 'HOSPITAL']],
  ['/profile', ['PATIENT', 'DOCTOR', 'HOSPITAL', 'ADMIN', 'SUPER_ADMIN']],
  ['/cases', ['HOSPITAL']],
  ['/patients', ['HOSPITAL', 'DOCTOR']],
  ['/team', ['HOSPITAL']],
  ['/desk', ['ADMIN', 'SUPER_ADMIN']],
  ['/verify', ['ADMIN']],
  ['/users', ['ADMIN', 'SUPER_ADMIN']],
  ['/audit', ['ADMIN']],
  ['/medicines', ['PATIENT']],
  [`/check-in/${ID}`, ['PATIENT']],
  [`/consultation/${ID}`, ['PATIENT', 'DOCTOR']],
  [`/patient/${ID}`, ['DOCTOR', 'HOSPITAL']],
  [`/desk/${ID}`, ['ADMIN']],
  ['/desk/metrics', ['ADMIN']],
  ['/support', ['PATIENT', 'DOCTOR']],
  ['/support/new', ['PATIENT']],
  [`/support/${ID}`, ['PATIENT']],
  ['/help', ['PATIENT']],
  ['/help/getting-started', ['PATIENT']],
  ['/mfa-setup', ['DOCTOR']],
];

const signedOut = ['/welcome', '/login', '/login-phone', '/register-patient', '/register-hospital', '/verify-email', '/forgot', '/reset', '/help', '/contact', `/invite/${'a'.repeat(32)}`];

describe('every screen opens', () => {
  it.each(signedIn.flatMap(([path, roles]) => roles.map((role) => [path, role] as const)))('%s as %s', async (path, role) => {
    useGeneratedApi();
    // Like a phone: the app starts, restores the session and opens Home; then the person goes to the screen.
    await renderApp('/', { user: me(role) });
    await waitFor(() => expect(screen).toHavePathname('/home'));
    // The audit trail is a hidden tab; the app links to it by its full route, as here.
    await act(async () => router.push((path === '/audit' ? '/(tabs)/audit' : path) as never));
    await waitFor(() => expect(screen).toHavePathname(path));
    await settle();
    expect(screen.toJSON()).not.toBeNull();
  });

  it.each(signedOut)('%s when signed out', async (path) => {
    useGeneratedApi();
    await renderApp(path);
    await waitFor(() => expect(screen).toHavePathname(path));
    await settle();
    expect(screen.toJSON()).not.toBeNull();
  });

  it('signed-out people are sent to the welcome screen from app screens', async () => {
    useGeneratedApi();
    await renderApp('/consultations');
    await settle();
    await waitFor(() => expect(screen).toHavePathname('/welcome'));
  });

  it.each(['/home', '/consultations', '/medicines', `/consultation/${ID}`])('signed out at %s: sent to welcome, never a crash', async (path) => {
    useGeneratedApi();
    await renderApp(path);
    await settle();
    await waitFor(() => expect(screen).toHavePathname('/welcome'));
    expect(screen.queryByText(/something went wrong/i)).toBeNull();
  });

  it('when two-step setup is required, the app opens on its setup screen', async () => {
    useGeneratedApi();
    await renderApp('/home', { user: me('DOCTOR'), mfaSetupRequired: true });
    await settle();
    await waitFor(() => expect(screen).toHavePathname('/mfa-setup'));
  });
});
