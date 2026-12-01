import { useQuery } from '@tanstack/react-query';
import { meService, notificationsService } from '../services/me.service';
import { authService, mfaService, type Reauth } from '../services/auth.service';
import { hospitalsService } from '../services/hospitals.service';
import type { Body } from '../types/api';
import { keys } from './keys';
import { useAction, type MutationOpts } from './mutation';

// ─── Profile and medical history ───────────────────────────────────────────

export const useUpdateMe = (opts?: MutationOpts<unknown, Body<'/api/v1/me', 'patch'>>) => useAction(meService.update, () => [keys.me], opts);
export const usePatientProfile = () => useQuery({ queryKey: keys.patientProfile, queryFn: meService.patientProfile });
export const useUpdatePatientProfile = (opts?: MutationOpts<unknown, Body<'/api/v1/me/patient-profile', 'patch'>>) => useAction(meService.updatePatientProfile, () => [keys.patientProfile], opts);
export const useAddHistory = (kind: 'allergies' | 'medications' | 'conditions', opts?: MutationOpts<unknown, Record<string, unknown>>) =>
  useAction(
    (body) => (kind === 'allergies' ? meService.addAllergy(body as never) : kind === 'medications' ? meService.addMedication(body as never) : meService.addCondition(body as never)),
    () => [keys.patientProfile],
    opts,
  );
export const useRemoveHistory = (kind: 'allergies' | 'medications' | 'conditions', opts?: MutationOpts<unknown, string>) => useAction((id) => meService.removeHistory(kind, id), () => [keys.patientProfile], opts);

// ─── Consent and privacy ───────────────────────────────────────────────────

export const useConsents = () => useQuery({ queryKey: keys.consents, queryFn: meService.consents });
export const useHospitalSearch = (q: string) => useQuery({ queryKey: keys.hospitals(q), queryFn: () => hospitalsService.search({ page: 1, pageSize: 20, q: q || undefined }) });
export const useGrantConsent = (opts?: MutationOpts<unknown, { hospitalId: string; scope: 'FULL_RECORD' | 'ENCOUNTERS_ONLY' }>) =>
  useAction((v) => meService.grantConsent(v.hospitalId, v.scope), () => [keys.consents], opts);
export const useRevokeConsent = (opts?: MutationOpts<unknown, string>) => useAction(meService.revokeConsent, () => [keys.consents], opts);
export const useAccessLog = (enabled = true) => useQuery({ queryKey: keys.accessLog, queryFn: () => meService.accessLog(), enabled });

// ─── Security ──────────────────────────────────────────────────────────────

export const useChangePassword = (opts?: MutationOpts<unknown, { currentPassword: string; newPassword: string }>) => useAction((v) => authService.changePassword(v.currentPassword, v.newPassword), () => [], opts);
export const useSignOutEverywhere = (opts?: MutationOpts<unknown, void>) => useAction(() => authService.logoutAll(), () => [], opts);
export const useMfaStatus = () => useQuery({ queryKey: keys.mfa, queryFn: mfaService.status });
export const useNewRecoveryCodes = (opts?: MutationOpts<Awaited<ReturnType<typeof mfaService.newRecoveryCodes>>, Reauth>) => useAction(mfaService.newRecoveryCodes, () => [keys.mfa], opts);
export const useChangeAuthenticatorStart = (opts?: MutationOpts<Awaited<ReturnType<typeof mfaService.changeStart>>, Reauth>) => useAction(mfaService.changeStart, () => [], opts);
export const useChangeAuthenticatorConfirm = (opts?: MutationOpts<unknown, string>) => useAction(mfaService.changeConfirm, () => [keys.mfa], opts);
export const useDisableMfa = (opts?: MutationOpts<unknown, Reauth>) => useAction(mfaService.disable, () => [keys.mfa, keys.me], opts);

// ─── Data rights ───────────────────────────────────────────────────────────

export const useDeletionPreview = (enabled: boolean) => useQuery({ queryKey: keys.deletionPreview, queryFn: meService.deletionPreview, enabled });
export const useDeleteAccount = (opts?: MutationOpts<Awaited<ReturnType<typeof meService.deleteAccount>>, Body<'/api/v1/me/delete-account', 'post'>>) => useAction(meService.deleteAccount, () => [], opts);

// ─── Notifications ─────────────────────────────────────────────────────────

export const useUnreadCount = (enabled: boolean) =>
  useQuery({ queryKey: keys.notifications.count, queryFn: async () => (await notificationsService.list({ pageSize: 1, unreadOnly: true })).unreadCount, refetchInterval: 60_000, enabled });
export const useNotifications = () => useQuery({ queryKey: keys.notifications.list, queryFn: () => notificationsService.list({ page: 1, pageSize: 50 }) });
export const useMarkAllRead = (opts?: MutationOpts<unknown, void>) => useAction(() => notificationsService.markRead(), () => [keys.notifications.all], opts);
