import { api } from '../api/http';
import { unwrap } from '../api/errors';
import type { Body, Query } from '../types/api';

const id = (v: string) => ({ params: { path: { id: v } } });

/** Platform administration: accounts, verification, audit trail. */
export const adminService = {
  stats: async () => unwrap(await api.GET('/api/v1/admin/stats')),
  attention: async () => unwrap(await api.GET('/api/v1/admin/attention')),

  users: async (query: Query<'/api/v1/admin/users', 'get'>) => unwrap(await api.GET('/api/v1/admin/users', { params: { query } })),
  user: async (userId: string) => unwrap(await api.GET('/api/v1/admin/users/{id}', id(userId))),
  setStatus: async (userId: string, status: 'ACTIVE' | 'SUSPENDED', reason: string) => unwrap(await api.POST('/api/v1/admin/users/{id}/status', { ...id(userId), body: { status, reason } })),
  resetMfa: async (userId: string, reason: string) => unwrap(await api.POST('/api/v1/admin/users/{id}/reset-mfa', { ...id(userId), body: { reason } })),
  deleteUser: async (userId: string, reason: string, closeHospitals = false) => unwrap(await api.POST('/api/v1/admin/users/{id}/delete', { ...id(userId), body: { reason, closeHospitals } })),
  promote: async (userId: string, reason: string) => unwrap(await api.POST('/api/v1/admin/users/{id}/promote', { ...id(userId), body: { reason } })),
  demote: async (userId: string, reason: string) => unwrap(await api.POST('/api/v1/admin/users/{id}/demote', { ...id(userId), body: { reason } })),
  addNote: async (userId: string, body: string) => unwrap(await api.POST('/api/v1/admin/users/{id}/notes', { ...id(userId), body: { body } })),
  signOut: async (userId: string, reason: string) => unwrap(await api.POST('/api/v1/admin/users/{id}/sign-out', { ...id(userId), body: { reason } })),

  hospitals: async (status: 'PENDING' | 'VERIFIED' | 'REJECTED') => unwrap(await api.GET('/api/v1/admin/hospitals', { params: { query: { page: 1, pageSize: 100, status } } })),
  verifyHospital: async (hospitalId: string, decision: 'VERIFIED' | 'REJECTED', note?: string) => unwrap(await api.POST('/api/v1/admin/hospitals/{id}/verification', { ...id(hospitalId), body: { decision, note } })),
  closeHospital: async (hospitalId: string, reason: string) => unwrap(await api.POST('/api/v1/admin/hospitals/{id}/close', { ...id(hospitalId), body: { reason } })),
  pendingDoctors: async () => unwrap(await api.GET('/api/v1/admin/doctors/pending')),
  verifyDoctor: async (doctorId: string, decision: 'VERIFIED' | 'REJECTED', note?: string) => unwrap(await api.POST('/api/v1/admin/doctors/{id}/verification', { ...id(doctorId), body: { decision, note } })),

  audit: async (query: Query<'/api/v1/admin/audit', 'get'>) => unwrap(await api.GET('/api/v1/admin/audit', { params: { query } })),
  verifyAudit: async () => unwrap(await api.GET('/api/v1/admin/audit/verify')),
};

export type RangeQuery = Query<'/api/v1/admin/analytics/overview', 'get'>;

/** Admin analytics: every section reads the same period. */
export const analyticsService = {
  overview: async (query: RangeQuery) => unwrap(await api.GET('/api/v1/admin/analytics/overview', { params: { query } })),
  clinical: async (query: RangeQuery) => unwrap(await api.GET('/api/v1/admin/analytics/clinical', { params: { query } })),
  operations: async (query: RangeQuery) => unwrap(await api.GET('/api/v1/admin/analytics/operations', { params: { query } })),
  funnel: async (query: RangeQuery) => unwrap(await api.GET('/api/v1/admin/analytics/funnel', { params: { query } })),
  geography: async (query: RangeQuery) => unwrap(await api.GET('/api/v1/admin/analytics/geography', { params: { query } })),
  leaderboards: async (query: RangeQuery) => unwrap(await api.GET('/api/v1/admin/analytics/leaderboards', { params: { query } })),
  revenue: async (query: RangeQuery) => unwrap(await api.GET('/api/v1/admin/analytics/revenue', { params: { query } })),
};

export type { Body };
