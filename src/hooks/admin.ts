import { useQuery } from '@tanstack/react-query';
import { adminService, analyticsService, type RangeQuery } from '../services/admin.service';
import type { Query } from '../types/api';
import { keys } from './keys';
import { useAction, type MutationOpts } from './mutation';

/** Platform admin console data: counts, the attention queue, accounts, verification, audit, analytics. */
export const useAdminStats = () => useQuery({ queryKey: keys.admin.stats, queryFn: adminService.stats, refetchInterval: 60_000 });
export const useAttention = () => useQuery({ queryKey: keys.admin.attention, queryFn: adminService.attention, refetchInterval: 60_000 });

export const useAdminUsers = (query: Query<'/api/v1/admin/users', 'get'>) => useQuery({ queryKey: keys.admin.users(query), queryFn: () => adminService.users(query) });
export const useAdminUser = (id: string) => useQuery({ queryKey: keys.admin.user(id), queryFn: () => adminService.user(id) });
export const useAddUserNote = (id: string, opts?: MutationOpts<unknown, string>) => useAction((body) => adminService.addNote(id, body), () => [keys.admin.user(id)], opts);
export const useSignOutUser = (id: string, opts?: MutationOpts<Awaited<ReturnType<typeof adminService.signOut>>, string>) => useAction((reason) => adminService.signOut(id, reason), () => [keys.admin.user(id)], opts);

export type UserAction = 'SUSPENDED' | 'ACTIVE' | 'MFA' | 'DELETE' | 'PROMOTE' | 'DEMOTE';
/** One reasoned action on an account (each is recorded in the audit trail with its reason). */
export const useUserAction = (opts?: MutationOpts<unknown, { id: string; action: UserAction; reason: string; closeHospitals?: boolean }>) =>
  useAction(
    ({ id, action, reason, closeHospitals }) => {
      switch (action) {
        case 'MFA': return adminService.resetMfa(id, reason);
        case 'DELETE': return adminService.deleteUser(id, reason, closeHospitals);
        case 'PROMOTE': return adminService.promote(id, reason);
        case 'DEMOTE': return adminService.demote(id, reason);
        default: return adminService.setStatus(id, action, reason);
      }
    },
    (v) => [keys.admin.usersAll, keys.admin.user(v.id)],
    opts,
  );

export const useAdminHospitals = (status: 'PENDING' | 'VERIFIED' | 'REJECTED') => useQuery({ queryKey: keys.admin.hospitals(status), queryFn: () => adminService.hospitals(status) });
export const usePendingDoctors = () => useQuery({ queryKey: keys.admin.pendingDoctors, queryFn: adminService.pendingDoctors });
export const useVerifyHospital = (opts?: MutationOpts<unknown, { id: string; decision: 'VERIFIED' | 'REJECTED'; note?: string }>) =>
  useAction((v) => adminService.verifyHospital(v.id, v.decision, v.note), () => [keys.admin.hospitalsAll, keys.admin.attention], opts);
export const useVerifyDoctorLicence = (opts?: MutationOpts<unknown, { id: string; decision: 'VERIFIED' | 'REJECTED' }>) =>
  useAction((v) => adminService.verifyDoctor(v.id, v.decision), () => [keys.admin.pendingDoctors, keys.admin.attention], opts);
export const useCloseHospitalAsAdmin = (opts?: MutationOpts<unknown, { id: string; reason: string }>) => useAction((v) => adminService.closeHospital(v.id, v.reason), () => [keys.admin.hospitalsAll], opts);

export const useAuditIntegrity = (enabled: boolean) => useQuery({ queryKey: keys.auditVerify, queryFn: adminService.verifyAudit, enabled, staleTime: 60_000 });

type Section = 'overview' | 'clinical' | 'operations' | 'funnel' | 'geography' | 'leaderboards' | 'revenue';
/** One analytics section for the current period (sections share the period engine, so they always agree). */
export function useAnalytics<S extends Section>(section: S, q: RangeQuery, enabled = true, refetchInterval?: number) {
  type Data = Awaited<ReturnType<(typeof analyticsService)[S]>>;
  const load = analyticsService[section] as unknown as (q: RangeQuery) => Promise<Data>;
  return useQuery<Data>({ queryKey: keys.analytics(section, q), queryFn: () => load(q), enabled, refetchInterval });
}
