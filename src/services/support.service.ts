import { API_ORIGIN, api, uploadFile, type LocalFile } from '../api/http';
import { ApiError, unwrap } from '../api/errors';
import type { Body, Json, Query } from '../types/api';

const id = (v: string) => ({ params: { path: { id: v } } });

/** Contact & support for signed-in users, plus the public contact form and private-link follow-up. */
export const supportService = {
  info: async () => unwrap(await api.GET('/api/v1/support/info')),
  context: async () => unwrap(await api.GET('/api/v1/support/context')),
  emergencyCheck: async (text: string) => unwrap(await api.POST('/api/v1/support/check', { body: { text } })),
  uploadAttachment: (file: LocalFile) => uploadFile<Json<'/api/v1/support/attachments', 'post', 201>>('/api/v1/support/attachments', file),

  myTickets: async (status: 'open' | 'closed' | 'all' = 'all') => unwrap(await api.GET('/api/v1/support/tickets', { params: { query: { status } } })),
  open: async (body: Body<'/api/v1/support/tickets', 'post'>) => unwrap(await api.POST('/api/v1/support/tickets', { body })),
  ticket: async (ticketId: string) => unwrap(await api.GET('/api/v1/support/tickets/{id}', id(ticketId))),
  reply: async (ticketId: string, body: string, attachmentIds?: string[]) => unwrap(await api.POST('/api/v1/support/tickets/{id}/messages', { ...id(ticketId), body: { body, attachmentIds } })),
  resolve: async (ticketId: string) => unwrap(await api.POST('/api/v1/support/tickets/{id}/resolve', id(ticketId))),
  rate: async (ticketId: string, rating: number, comment?: string) => unwrap(await api.POST('/api/v1/support/tickets/{id}/rating', { ...id(ticketId), body: { rating, comment } })),

  contact: async (body: Body<'/api/v1/support/contact', 'post'>) => unwrap(await api.POST('/api/v1/support/contact', { body })),
  /** Private-link follow-up: the token travels in a header, never in a URL the server logs. */
  publicTicket: async (reference: string, token: string) => publicCall<Json<'/api/v1/support/public/{reference}', 'get'>>(`/api/v1/support/public/${reference}`, token),
  publicReply: async (reference: string, token: string, body: string) => publicCall<Json<'/api/v1/support/public/{reference}/messages', 'post'>>(`/api/v1/support/public/${reference}/messages`, token, { body }),
};

async function publicCall<T>(path: string, token: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_ORIGIN}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Support-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { code?: string; message?: string } };
  if (!res.ok) throw new ApiError(res.status, json.error?.code ?? 'ERROR', json.error?.message ?? 'Something went wrong');
  return json;
}

/** The support desk (SmartDoc admins). */
export const supportDeskService = {
  queue: async (query: Query<'/api/v1/admin/support/tickets', 'get'>) => unwrap(await api.GET('/api/v1/admin/support/tickets', { params: { query } })),
  ticket: async (ticketId: string) => unwrap(await api.GET('/api/v1/admin/support/tickets/{id}', id(ticketId))),
  reply: async (ticketId: string, body: Body<'/api/v1/admin/support/tickets/{id}/reply', 'post'>) => unwrap(await api.POST('/api/v1/admin/support/tickets/{id}/reply', { ...id(ticketId), body })),
  update: async (ticketId: string, body: Body<'/api/v1/admin/support/tickets/{id}', 'patch'>) => unwrap(await api.PATCH('/api/v1/admin/support/tickets/{id}', { ...id(ticketId), body })),
  note: async (ticketId: string, body: string) => unwrap(await api.POST('/api/v1/admin/support/tickets/{id}/notes', { ...id(ticketId), body: { body } })),
  merge: async (ticketId: string, intoReference: string) => unwrap(await api.POST('/api/v1/admin/support/tickets/{id}/merge', { ...id(ticketId), body: { intoReference } })),
  bulk: async (body: Body<'/api/v1/admin/support/tickets/bulk', 'post'>) => unwrap(await api.POST('/api/v1/admin/support/tickets/bulk', { body })),
  agents: async () => unwrap(await api.GET('/api/v1/admin/support/agents')),
  metrics: async (query: Query<'/api/v1/admin/support/metrics', 'get'>) => unwrap(await api.GET('/api/v1/admin/support/metrics', { params: { query } })),

  cannedReplies: async (query: Query<'/api/v1/admin/support/canned-replies', 'get'> = {}) => unwrap(await api.GET('/api/v1/admin/support/canned-replies', { params: { query } })),
  createCanned: async (body: Body<'/api/v1/admin/support/canned-replies', 'post'>) => unwrap(await api.POST('/api/v1/admin/support/canned-replies', { body })),
  updateCanned: async (cannedId: string, body: Body<'/api/v1/admin/support/canned-replies/{id}', 'patch'>) => unwrap(await api.PATCH('/api/v1/admin/support/canned-replies/{id}', { ...id(cannedId), body })),
  deleteCanned: async (cannedId: string) => unwrap(await api.DELETE('/api/v1/admin/support/canned-replies/{id}', id(cannedId))),
  renderCanned: async (cannedId: string, ticketId: string) => unwrap(await api.POST('/api/v1/admin/support/canned-replies/{id}/render', { ...id(cannedId), body: { ticketId } })),
};

/** The help centre: public reading and search; admin editing and insights. */
export const helpService = {
  home: async (audience?: 'EVERYONE' | 'PATIENT' | 'DOCTOR' | 'HOSPITAL') => unwrap(await api.GET('/api/v1/help', { params: { query: { audience } } })),
  articles: async (query: Query<'/api/v1/help/articles', 'get'>) => unwrap(await api.GET('/api/v1/help/articles', { params: { query } })),
  article: async (slug: string) => unwrap(await api.GET('/api/v1/help/articles/{slug}', { params: { path: { slug } } })),
  feedback: async (slug: string, helpful: boolean, comment?: string) => unwrap(await api.POST('/api/v1/help/articles/{slug}/feedback', { params: { path: { slug } }, body: { helpful, comment } })),

  adminList: async (query: Query<'/api/v1/admin/help/articles', 'get'> = {}) => unwrap(await api.GET('/api/v1/admin/help/articles', { params: { query } })),
  adminGet: async (articleId: string) => unwrap(await api.GET('/api/v1/admin/help/articles/{id}', id(articleId))),
  create: async (body: Body<'/api/v1/admin/help/articles', 'post'>) => unwrap(await api.POST('/api/v1/admin/help/articles', { body })),
  update: async (articleId: string, body: Body<'/api/v1/admin/help/articles/{id}', 'patch'>) => unwrap(await api.PATCH('/api/v1/admin/help/articles/{id}', { ...id(articleId), body })),
  remove: async (articleId: string) => unwrap(await api.DELETE('/api/v1/admin/help/articles/{id}', id(articleId))),
  insights: async () => unwrap(await api.GET('/api/v1/admin/help/insights')),
};
