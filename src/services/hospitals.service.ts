import { api } from '../api/http';
import { unwrap } from '../api/errors';
import type { Body, Json, Query } from '../types/api';

const h = (hospitalId: string) => ({ params: { path: { hospitalId } } });

/** Hospital accounts: details, documents, doctors and co-administrators, invitations, monitoring, closure. */
export const hospitalsService = {
  search: async (query: Query<'/api/v1/hospitals', 'get'> = {}) => unwrap(await api.GET('/api/v1/hospitals', { params: { query } })),
  get: async (hospitalId: string) => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}', h(hospitalId))),
  update: async (hospitalId: string, body: Body<'/api/v1/hospitals/{hospitalId}', 'patch'>) => unwrap(await api.PATCH('/api/v1/hospitals/{hospitalId}', { ...h(hospitalId), body })),

  members: async (hospitalId: string, query: Query<'/api/v1/hospitals/{hospitalId}/members', 'get'> = {}) =>
    unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/members', { params: { path: { hospitalId }, query } })),
  /** End a doctor's (or co-administrator's) access. Their open consultations go back to the queue. */
  revokeMember: async (hospitalId: string, userId: string, reason: string) =>
    unwrap(await api.POST('/api/v1/hospitals/{hospitalId}/members/{userId}/revoke', { params: { path: { hospitalId, userId } }, body: { reason } })),
  verifyDoctor: async (hospitalId: string, userId: string, decision: 'VERIFIED' | 'REJECTED', note?: string) =>
    unwrap(await api.POST('/api/v1/hospitals/{hospitalId}/doctors/{userId}/verification', { params: { path: { hospitalId, userId } }, body: { decision, note } })),

  invites: async (hospitalId: string) => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/invites', h(hospitalId))),
  invite: async (hospitalId: string, body: Body<'/api/v1/hospitals/{hospitalId}/invites', 'post'>) => unwrap(await api.POST('/api/v1/hospitals/{hospitalId}/invites', { ...h(hospitalId), body })),
  cancelInvite: async (hospitalId: string, inviteId: string) => unwrap(await api.DELETE('/api/v1/hospitals/{hospitalId}/invites/{inviteId}', { params: { path: { hospitalId, inviteId } } })),

  dashboard: async (hospitalId: string) => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/dashboard', h(hospitalId))),
  encounters: async (hospitalId: string, query: Query<'/api/v1/hospitals/{hospitalId}/encounters', 'get'> = {}) =>
    unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/encounters', { params: { path: { hospitalId }, query } })),
  patients: async (hospitalId: string, query: Query<'/api/v1/hospitals/{hospitalId}/patients', 'get'> = {}) =>
    unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/patients', { params: { path: { hospitalId }, query } })),
  audit: async (hospitalId: string, query: Query<'/api/v1/hospitals/{hospitalId}/audit', 'get'>) => unwrap(await api.GET('/api/v1/hospitals/{hospitalId}/audit', { params: { path: { hospitalId }, query } })),
  /** Close the hospital's account: every doctor and administrator loses access through it. */
  close: async (hospitalId: string, body: Body<'/api/v1/hospitals/{hospitalId}/close', 'post'>) => unwrap(await api.POST('/api/v1/hospitals/{hospitalId}/close', { ...h(hospitalId), body })),
};
