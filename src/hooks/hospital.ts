import { useQuery } from '@tanstack/react-query';
import { hospitalsService } from '../services/hospitals.service';
import type { Body, Query } from '../types/api';
import { keys } from './keys';
import { useAction, type MutationOpts } from './mutation';

/** Hospital console data: dashboard, cases, patients, doctors and administrators, invitations, settings. */
export const useHospitalDashboard = (hospitalId: string) =>
  useQuery({ queryKey: keys.hospitalDashboard(hospitalId), queryFn: () => hospitalsService.dashboard(hospitalId), refetchInterval: 30_000, enabled: !!hospitalId });
export const useHospitalEncounters = (hospitalId: string, query: Query<'/api/v1/hospitals/{hospitalId}/encounters', 'get'>) =>
  useQuery({ queryKey: keys.hospitalEncounters(hospitalId, query), queryFn: () => hospitalsService.encounters(hospitalId, query), enabled: !!hospitalId, refetchInterval: 30_000 });
export const useHospitalPatients = (hospitalId: string, q: string) =>
  useQuery({ queryKey: keys.hospitalPatients(hospitalId, q), queryFn: () => hospitalsService.patients(hospitalId, { page: 1, pageSize: 100, q: q || undefined }), enabled: !!hospitalId });
export const useHospital = (hospitalId: string) => useQuery({ queryKey: keys.hospital(hospitalId), queryFn: () => hospitalsService.get(hospitalId), enabled: !!hospitalId });
export const useUpdateHospital = (hospitalId: string, opts?: MutationOpts<unknown, Body<'/api/v1/hospitals/{hospitalId}', 'patch'>>) =>
  useAction((body) => hospitalsService.update(hospitalId, body), () => [keys.hospital(hospitalId)], opts);

export const useMembers = (hospitalId: string) => useQuery({ queryKey: keys.members(hospitalId), queryFn: () => hospitalsService.members(hospitalId, { status: 'all' }), enabled: !!hospitalId });
export const useRevokeMember = (hospitalId: string, opts?: MutationOpts<Awaited<ReturnType<typeof hospitalsService.revokeMember>>, { userId: string; reason: string }>) =>
  useAction((v) => hospitalsService.revokeMember(hospitalId, v.userId, v.reason), () => [keys.members(hospitalId), keys.hospitalDashboard(hospitalId)], opts);
export const useVerifyDoctor = (hospitalId: string, opts?: MutationOpts<unknown, { userId: string; decision: 'VERIFIED' | 'REJECTED' }>) =>
  useAction((v) => hospitalsService.verifyDoctor(hospitalId, v.userId, v.decision), () => [keys.members(hospitalId)], opts);

export const useInvites = (hospitalId: string) => useQuery({ queryKey: keys.invites(hospitalId), queryFn: () => hospitalsService.invites(hospitalId), enabled: !!hospitalId });
export const useInvite = (hospitalId: string, opts?: MutationOpts<unknown, Body<'/api/v1/hospitals/{hospitalId}/invites', 'post'>>) =>
  useAction((body) => hospitalsService.invite(hospitalId, body), () => [keys.invites(hospitalId)], opts);
export const useCancelInvite = (hospitalId: string, opts?: MutationOpts<unknown, string>) => useAction((inviteId) => hospitalsService.cancelInvite(hospitalId, inviteId), () => [keys.invites(hospitalId)], opts);
export const useCloseHospital = (hospitalId: string, opts?: MutationOpts<Awaited<ReturnType<typeof hospitalsService.close>>, Body<'/api/v1/hospitals/{hospitalId}/close', 'post'>>) =>
  useAction((body) => hospitalsService.close(hospitalId, body), () => [], opts);
