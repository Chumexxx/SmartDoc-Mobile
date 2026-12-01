import { api, shareAuthenticatedFile } from '../api/http';
import { unwrap } from '../api/errors';
import type { Body } from '../types/api';

type HistoryKind = 'allergies' | 'medications' | 'conditions';

/** The signed-in user's own account: profile, medical history, consent, access log, data rights. */
export const meService = {
  me: async () => unwrap(await api.GET('/api/v1/me')),
  update: async (body: Body<'/api/v1/me', 'patch'>) => unwrap(await api.PATCH('/api/v1/me', { body })),

  patientProfile: async () => unwrap(await api.GET('/api/v1/me/patient-profile')),
  updatePatientProfile: async (body: Body<'/api/v1/me/patient-profile', 'patch'>) => unwrap(await api.PATCH('/api/v1/me/patient-profile', { body })),
  addAllergy: async (body: Body<'/api/v1/me/patient-profile/allergies', 'post'>) => unwrap(await api.POST('/api/v1/me/patient-profile/allergies', { body })),
  addMedication: async (body: Body<'/api/v1/me/patient-profile/medications', 'post'>) => unwrap(await api.POST('/api/v1/me/patient-profile/medications', { body })),
  addCondition: async (body: Body<'/api/v1/me/patient-profile/conditions', 'post'>) => unwrap(await api.POST('/api/v1/me/patient-profile/conditions', { body })),
  removeHistory: async (kind: HistoryKind, id: string) => {
    const path = { params: { path: { id } } };
    if (kind === 'allergies') return unwrap(await api.DELETE('/api/v1/me/patient-profile/allergies/{id}', path));
    if (kind === 'medications') return unwrap(await api.DELETE('/api/v1/me/patient-profile/medications/{id}', path));
    return unwrap(await api.DELETE('/api/v1/me/patient-profile/conditions/{id}', path));
  },

  consents: async () => unwrap(await api.GET('/api/v1/me/consents')),
  grantConsent: async (hospitalId: string, scope: 'FULL_RECORD' | 'ENCOUNTERS_ONLY') => unwrap(await api.POST('/api/v1/me/consents', { body: { hospitalId, scope } })),
  revokeConsent: async (id: string) => unwrap(await api.DELETE('/api/v1/me/consents/{id}', { params: { path: { id } } })),
  accessLog: async (page = 1, pageSize = 50) => unwrap(await api.GET('/api/v1/me/access-log', { params: { query: { page, pageSize } } })),

  exportData: () => shareAuthenticatedFile('/api/v1/me/export', 'smartdoc-my-data.json', 'application/json'),
  deletionPreview: async () => unwrap(await api.GET('/api/v1/me/delete-account')),
  deleteAccount: async (body: Body<'/api/v1/me/delete-account', 'post'>) => unwrap(await api.POST('/api/v1/me/delete-account', { body })),
};

/** In-app notifications and push devices. */
export const notificationsService = {
  list: async (query: { page?: number; pageSize?: number; unreadOnly?: boolean } = {}) => unwrap(await api.GET('/api/v1/me/notifications', { params: { query: { page: 1, pageSize: 30, ...query } } })),
  markRead: async (ids?: string[]) => unwrap(await api.POST('/api/v1/me/notifications/read', { body: ids ? { ids } : {} })),
  registerDevice: async (token: string, platform: 'ios' | 'android' | 'web') => unwrap(await api.POST('/api/v1/me/devices', { body: { token, platform } })),
  unregisterDevice: async (token: string) => unwrap(await api.DELETE('/api/v1/me/devices/{token}', { params: { path: { token } } })),
};
