import { api } from '../api/http';
import { unwrap } from '../api/errors';
import type { Body } from '../types/api';

/** Sign-up, sign-in, sessions, passwords, invitations and two-step verification. */
export const authService = {
  registerPatient: async (body: Body<'/api/v1/auth/register/patient', 'post'>) => unwrap(await api.POST('/api/v1/auth/register/patient', { body })),
  registerHospital: async (body: Body<'/api/v1/auth/register/hospital', 'post'>) => unwrap(await api.POST('/api/v1/auth/register/hospital', { body })),
  verifyEmail: async (email: string, code: string) => unwrap(await api.POST('/api/v1/auth/verify-email', { body: { email, code } })),
  resendVerification: async (email: string) => unwrap(await api.POST('/api/v1/auth/verify-email/resend', { body: { email } })),

  // Patients: other ways to sign in
  options: async () => unwrap(await api.GET('/api/v1/auth/options')),
  phoneStart: async (phone: string) => unwrap(await api.POST('/api/v1/auth/phone/start', { body: { phone } })),
  phoneVerify: async (phone: string, code: string) => unwrap(await api.POST('/api/v1/auth/phone/verify', { body: { phone, code } })),
  social: async (provider: 'google' | 'apple', body: Body<'/api/v1/auth/oauth/{provider}', 'post'>) => unwrap(await api.POST('/api/v1/auth/oauth/{provider}', { params: { path: { provider } }, body })),

  login: async (email: string, password: string) => unwrap(await api.POST('/api/v1/auth/login', { body: { email, password } })),
  /** Second step: an authenticator code or a one-time recovery code. */
  loginMfa: async (mfaToken: string, factor: { code: string } | { recoveryCode: string }) => unwrap(await api.POST('/api/v1/auth/login/mfa', { body: { mfaToken, ...factor } })),
  logout: async () => unwrap(await api.POST('/api/v1/auth/logout')),
  logoutAll: async () => unwrap(await api.POST('/api/v1/auth/logout-all')),

  forgotPassword: async (email: string) => unwrap(await api.POST('/api/v1/auth/password/forgot', { body: { email } })),
  resetPassword: async (body: Body<'/api/v1/auth/password/reset', 'post'>) => unwrap(await api.POST('/api/v1/auth/password/reset', { body })),
  changePassword: async (currentPassword: string, newPassword: string) => unwrap(await api.POST('/api/v1/auth/password/change', { body: { currentPassword, newPassword } })),

  /** The national health facility registry: hospitals register as one of these facilities. */
  searchFacilities: async (q: string, state?: string) => unwrap(await api.GET('/api/v1/facilities', { params: { query: { q, state, limit: 10 } } })),

  invite: async (token: string) => unwrap(await api.GET('/api/v1/auth/invites/{token}', { params: { path: { token } } })),
  acceptInvite: async (token: string, body: Body<'/api/v1/auth/invites/{token}/accept', 'post'>) => unwrap(await api.POST('/api/v1/auth/invites/{token}/accept', { params: { path: { token } }, body })),
  /** Join a hospital with the account you're signed in to. */
  joinInvite: async (token: string) => unwrap(await api.POST('/api/v1/auth/invites/{token}/join', { params: { path: { token } } })),
};

/** Re-authentication for sensitive changes: password plus an authenticator or recovery code. */
export type Reauth = { password: string; code?: string; recoveryCode?: string };

export const mfaService = {
  status: async () => unwrap(await api.GET('/api/v1/auth/mfa')),
  setup: async () => unwrap(await api.POST('/api/v1/auth/mfa/setup')),
  enable: async (code: string) => unwrap(await api.POST('/api/v1/auth/mfa/enable', { body: { code } })),
  newRecoveryCodes: async (body: Reauth) => unwrap(await api.POST('/api/v1/auth/mfa/recovery-codes', { body })),
  changeStart: async (body: Reauth) => unwrap(await api.POST('/api/v1/auth/mfa/change/start', { body })),
  changeConfirm: async (code: string) => unwrap(await api.POST('/api/v1/auth/mfa/change/confirm', { body: { code } })),
  disable: async (body: Reauth) => unwrap(await api.POST('/api/v1/auth/mfa/disable', { body })),
};
