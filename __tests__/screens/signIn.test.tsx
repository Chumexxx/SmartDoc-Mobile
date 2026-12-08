import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderApp } from '../support/render';
import { respond, useGeneratedApi } from '../support/api';
import { me, testPassword } from '../support/factories';

describe('signing in', () => {
  it('a signed-out person lands on the welcome screen', async () => {
    await renderApp('/');
    expect(await screen.findByText(/smartdoc/i)).toBeTruthy();
  });

  it('a stored session opens straight into the app', async () => {
    useGeneratedApi();
    await renderApp('/', { user: me('PATIENT') });
    await waitFor(() => expect(screen).toHavePathname('/home'));
  });

  it('email and password', async () => {
    const user = me('PATIENT');
    const calls = respond('post', '/api/v1/auth/login', { mfaRequired: false, accessToken: 't', refreshToken: 'r', expiresIn: 900, mfaSetupRequired: false, user });
    useGeneratedApi();
    await renderApp('/login');
    await fireEvent.changeText(await screen.findByLabelText(/email/i), 'ada@test.ng');
    await fireEvent.changeText(screen.getByLabelText(/password/i), testPassword());
    await fireEvent.press(screen.getByRole('button', { name: /^(sign|log) in$/i }));
    await waitFor(() => expect(calls[0]?.body).toMatchObject({ email: 'ada@test.ng', password: testPassword() }));
    await waitFor(() => expect(screen).toHavePathname('/home'));
  });
});
