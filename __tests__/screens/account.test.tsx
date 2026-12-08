/** Getting into the app on a phone: signing up, verifying, two-step sign-in, phone sign-in, passwords and sessions. */
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { refreshSession } from '../../src/api/http';
import { renderApp, openAs, settle } from '../support/render';
import { apiError, fakeFetch, respond, useGeneratedApi } from '../support/api';
import { secureItems, sqliteTables } from '../support/native';
import { me, testPassword } from '../support/factories';

const session = (user = me('PATIENT'), over: object = {}) => ({ mfaRequired: false, accessToken: 'a', refreshToken: 'r', expiresIn: 900, mfaSetupRequired: false, user, ...over });
const type = (label: RegExp | string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
const press = (name: RegExp | string) => fireEvent.press(screen.getByRole('button', { name }));

describe('signing in', () => {
  it('with two-step verification: asks for the code, then signs in and keeps the session in secure storage', async () => {
    useGeneratedApi();
    const first = respond('post', '/api/v1/auth/login', { mfaRequired: true, mfaToken: 'mfa-token' });
    const second = respond('post', '/api/v1/auth/login/mfa', { ...session(me('DOCTOR')), refreshToken: 'stored-refresh', recoveryCodesLeft: 5 });
    await renderApp('/login');
    await type(/email/i, 'musa@test.ng');
    await type(/password/i, testPassword());
    await press('Log in');
    expect(await screen.findByText('Two-step verification')).toBeTruthy();
    expect(first).toHaveLength(1);
    await type('Code', '123456');
    await press('Verify');
    await waitFor(() => expect(second[0]?.body).toEqual({ mfaToken: 'mfa-token', code: '123456' }));
    await waitFor(() => expect(screen).toHavePathname('/home'));
    expect(secureItems.get('sd.refresh')).toBe('stored-refresh');
  });

  it('can use a recovery code instead of the authenticator', async () => {
    useGeneratedApi();
    respond('post', '/api/v1/auth/login', { mfaRequired: true, mfaToken: 'mfa-token' });
    const second = respond('post', '/api/v1/auth/login/mfa', session(me('DOCTOR')));
    await renderApp('/login');
    await type(/email/i, 'musa@test.ng');
    await type(/password/i, testPassword());
    await press('Log in');
    await fireEvent.press(await screen.findByText(/use a recovery code/i));
    await type('Recovery code', 'abcde-fghij');
    await press('Verify');
    await waitFor(() => expect(second[0]?.body).toEqual({ mfaToken: 'mfa-token', recoveryCode: 'ABCDE-FGHIJ' }));
  });

  it('shows the server’s reason when sign-in fails', async () => {
    useGeneratedApi();
    respond('post', '/api/v1/auth/login', apiError('Email or password is incorrect', 'INVALID_CREDENTIALS'), 401);
    await renderApp('/login');
    await type(/email/i, 'ada@test.ng');
    await type(/password/i, 'wrong');
    await press('Log in');
    expect(await screen.findByText(/email or password is incorrect/i)).toBeTruthy();
  });

  it('an unverified email is sent to verification with a fresh code', async () => {
    useGeneratedApi();
    respond('post', '/api/v1/auth/login', apiError('Verify your email first', 'FORBIDDEN', { code: 'EMAIL_NOT_VERIFIED' }), 403);
    const resent = respond('post', '/api/v1/auth/verify-email/resend', { ok: true });
    await renderApp('/login');
    await type(/email/i, 'new@test.ng');
    await type(/password/i, testPassword());
    await press('Log in');
    await waitFor(() => expect(screen).toHavePathname('/verify-email'));
    expect(resent[0]?.body).toEqual({ email: 'new@test.ng' });
  });

  it('with a phone number and a texted code', async () => {
    useGeneratedApi();
    const start = respond('post', '/api/v1/auth/phone/start', { message: 'We sent a code to your phone.' });
    const verify = respond('post', '/api/v1/auth/phone/verify', session());
    await renderApp('/login-phone');
    await type('Phone number', '0803 123 4567');
    await press('Send code');
    expect(await screen.findByText('We sent a code to your phone.')).toBeTruthy();
    expect(start[0]?.body).toEqual({ phone: '08031234567' });
    await type('6-digit code', '654321');
    await press('Sign in');
    await waitFor(() => expect(verify[0]?.body).toEqual({ phone: '08031234567', code: '654321' }));
    await waitFor(() => expect(screen).toHavePathname('/home'));
  });
});

describe('creating an account', () => {
  it('a patient must agree to data processing, then verifies their email', async () => {
    useGeneratedApi();
    const reg = respond('post', '/api/v1/auth/register/patient', { email: 'ada@test.ng', message: 'Check your email' }, 201);
    const verified = respond('post', '/api/v1/auth/verify-email', { ok: true });
    await renderApp('/register-patient');
    await type('First name', 'Ada');
    await type('Last name', 'Eze');
    await type(/^email/i, 'ada@test.ng');
    await type(/^password/i, testPassword());
    expect(screen.getByRole('button', { name: 'Create an account' })).toBeDisabled();
    await fireEvent(screen.getByLabelText(/processing my health information/i), 'valueChange', true);
    await press('Create an account');
    await waitFor(() => expect(reg[0]?.body).toMatchObject({ firstName: 'Ada', email: 'ada@test.ng', acceptDataProcessing: true }));
    expect((reg[0]!.body as { phone?: string }).phone).toBeUndefined();
    await waitFor(() => expect(screen).toHavePathname('/verify-email'));
    await type('Code', '12a3456');
    await press('Verify');
    await waitFor(() => expect(verified[0]?.body).toEqual({ email: 'ada@test.ng', code: '123456' }));
    await waitFor(() => expect(screen).toHavePathname('/login'));
  });

  it('a hospital picks its facility from the national registry', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/facilities', [{ facilityCode: 'LA/001', name: 'Ikeja General', state: 'Lagos', lga: 'Ikeja', ownership: 'Public', facilityLevel: 'Secondary', operationalStatus: 'Operational', available: true }]);
    const reg = respond('post', '/api/v1/auth/register/hospital', { email: 'admin@ikeja.ng', message: 'ok' }, 201);
    await renderApp('/register-hospital');
    await type(/find your hospital/i, 'Ikeja');
    await act(async () => void jest.advanceTimersByTime(400));
    await fireEvent.press(await screen.findByText('Ikeja General'));
    await type('Hospital email', 'info@ikeja.ng');
    await press('Continue');
    await type('First name', 'Bola');
    await type('Last name', 'Ade');
    await type('Work email', 'admin@ikeja.ng');
    await type('Password', testPassword());
    await fireEvent(screen.getByLabelText(/authorised to register this hospital/i), 'valueChange', true);
    await press('Create account');
    await waitFor(() => expect(reg[0]?.body).toMatchObject({ hospital: { facilityCode: 'LA/001', email: 'info@ikeja.ng' }, admin: { email: 'admin@ikeja.ng' }, acceptTerms: true }));
    await waitFor(() => expect(screen).toHavePathname('/verify-email'));
  });

  it('a doctor accepts a hospital’s invitation with their licence number', async () => {
    useGeneratedApi();
    respond('get', '/api/v1/auth/invites/:token', { email: 'musa@test.ng', firstName: 'Musa', lastName: 'Bello', role: 'DOCTOR', hospitalName: 'Lagos General', accountExists: false });
    const accepted = respond('post', '/api/v1/auth/invites/:token/accept', { ok: true });
    await renderApp(`/invite/${'t'.repeat(32)}`);
    await type(await screen.findByLabelText('MDCN licence number').then(() => 'MDCN licence number'), 'MDCN/123');
    await type('Password', testPassword());
    await fireEvent(screen.getByLabelText(/patient-confidentiality/i), 'valueChange', true);
    await press('Create account');
    await waitFor(() => expect(accepted[0]?.body).toMatchObject({ mdcnLicenseNumber: 'MDCN/123', acceptTerms: true }));
    await waitFor(() => expect(screen).toHavePathname('/login'));
  });
});

describe('passwords', () => {
  it('forgot password sends a code and opens the reset screen; a wrong code is explained', async () => {
    useGeneratedApi();
    const asked = respond('post', '/api/v1/auth/password/forgot', { message: 'sent' });
    respond('post', '/api/v1/auth/password/reset', apiError('That code is incorrect or has expired.'), 400);
    await renderApp('/forgot');
    await type(/email/i, 'ada@test.ng');
    await press('Send code');
    await waitFor(() => expect(asked[0]?.body).toEqual({ email: 'ada@test.ng' }));
    await waitFor(() => expect(screen).toHavePathname('/reset'));
    await type('Code', '000000');
    await type('New password', testPassword('new'));
    await press('Save');
    expect(await screen.findByText(/code is incorrect/i)).toBeTruthy();
  });
});

describe('two-step setup', () => {
  it('turns on the authenticator and shows recovery codes once', async () => {
    useGeneratedApi();
    respond('post', '/api/v1/auth/mfa/setup', { secret: 'JBSWY3DPEHPK3PXP', otpauthUrl: 'otpauth://totp/SmartDoc?secret=JBSWY3DPEHPK3PXP' });
    const enabled = respond('post', '/api/v1/auth/mfa/enable', { ...session(me('DOCTOR')), recoveryCodes: ['AAAAA-11111', 'BBBBB-22222'] });
    await renderApp('/', { user: me('DOCTOR'), mfaSetupRequired: true });
    await waitFor(() => expect(screen).toHavePathname('/mfa-setup'));
    await type(await screen.findByLabelText('6-digit code from the app').then(() => '6-digit code from the app'), '123456');
    await press('Turn on');
    await waitFor(() => expect(enabled[0]?.body).toEqual({ code: '123456' }));
    expect(await screen.findByText('Save your recovery codes')).toBeTruthy();
    expect(screen.getByText(/AAAAA-11111/)).toBeTruthy();
  });
});

describe('sessions', () => {
  it('when the session is revoked elsewhere, the app returns to welcome instead of crashing', async () => {
    useGeneratedApi();
    await openAs(me('PATIENT'), '/consultations');
    respond('post', '/api/v1/auth/refresh', apiError('Session ended', 'UNAUTHORIZED'), 401);
    await act(async () => void (await refreshSession()));
    await settle();
    await waitFor(() => expect(screen).toHavePathname('/welcome'));
    expect(screen.queryByText(/something went wrong/i)).toBeNull();
    expect(secureItems.has('sd.refresh')).toBe(false);
  });

  it('signing out ends the session on the server and wipes health data cached on the phone', async () => {
    useGeneratedApi();
    const out = respond('post', '/api/v1/auth/logout', { ok: true });
    await openAs(me('PATIENT'), '/profile');
    await waitFor(() => expect(sqliteTables.cache.size).toBeGreaterThan(0)); // the profile is cached for offline use
    await fireEvent.press(await screen.findByRole('button', { name: /sign out|log out/i }));
    await waitFor(() => expect(out).toHaveLength(1));
    await waitFor(() => expect(screen).toHavePathname('/welcome'));
    expect(sqliteTables.cache.size).toBe(0);
    expect(secureItems.has('sd.refresh')).toBe(false);
  });

  it('opened with no network, the app shows the cached profile instead of signing the person out', async () => {
    useGeneratedApi();
    sqliteTables.cache.set('me', JSON.stringify(me('PATIENT', { firstName: 'Chika' })));
    const real = fakeFetch.getMockImplementation()!;
    fakeFetch.mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/auth/refresh')) throw new TypeError('Network request failed');
      return real(input, init);
    });
    await renderApp('/', { storedRefreshToken: 'kept' });
    await waitFor(() => expect(screen).toHavePathname('/home'));
    expect(await screen.findByText(/Chika/)).toBeTruthy();
    expect(secureItems.get('sd.refresh')).toBe('kept');
    fakeFetch.mockImplementation(real);
  });
});
