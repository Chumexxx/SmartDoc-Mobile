import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from './schema';
import { API_URL } from '../config';
import { secure } from './secureStore';

const REFRESH_KEY = 'sd.refresh';
let accessToken: string | null = null;
export const getAccessToken = () => accessToken;

type Json<P extends keyof paths, M extends keyof paths[P], S extends number = 200> = paths[P][M] extends {
  responses: { [K in S]: { content: { 'application/json': infer T } } };
}
  ? T
  : never;
export type Me = Json<'/api/v1/me', 'get'>;
export type EncounterDetail = Json<'/api/v1/encounters/{id}', 'get'>;
export type EncounterSummary = Json<'/api/v1/encounters', 'get'>[number];
export type Message = Json<'/api/v1/encounters/{id}/messages', 'get'>[number];
export type SendResult = Json<'/api/v1/encounters/{id}/messages', 'post'>;
export type QueueItem = Json<'/api/v1/clinical/queue', 'get'>[number];
export type CallCredentials = Json<'/api/v1/clinical/calls/{id}/join', 'post'>;
export type PatientProfile = Json<'/api/v1/me/patient-profile', 'get'>;
export type TriageLevel = 'RED' | 'ORANGE' | 'YELLOW' | 'GREEN';

export interface SessionPayload {
  accessToken: string;
  refreshToken?: string;
  mfaSetupRequired: boolean;
  user: Me;
}

type Listener = (s: SessionPayload | null) => void;
const listeners = new Set<Listener>();
export const onSessionChange = (l: Listener) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Store a new session from login / MFA / refresh. Native clients receive the refresh token in the body. */
export async function saveSession(s: SessionPayload) {
  accessToken = s.accessToken;
  if (s.refreshToken) await secure.set(REFRESH_KEY, s.refreshToken);
}

export async function clearSession() {
  accessToken = null;
  await secure.del(REFRESH_KEY);
}

let refreshing: Promise<SessionPayload | null> | null = null;
export function refreshSession(): Promise<SessionPayload | null> {
  refreshing ??= (async () => {
    const token = await secure.get(REFRESH_KEY);
    if (!token) return null;
    const r = await fetch(`${API_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: token }),
    }).catch(() => null);
    if (!r) return null; // offline: keep the stored token and try again later
    if (!r.ok) {
      await clearSession();
      listeners.forEach((l) => l(null));
      return null;
    }
    const s = (await r.json()) as SessionPayload;
    await saveSession(s);
    listeners.forEach((l) => l(s));
    return s;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

const auth: Middleware = {
  onRequest({ request }) {
    if (accessToken && !request.headers.has('Authorization')) request.headers.set('Authorization', `Bearer ${accessToken}`);
    return request;
  },
};

const fetchWithRefresh: typeof fetch = async (input, init) => {
  const req = new Request(input, init);
  const retry = req.clone();
  const res = await fetch(req);
  if (res.status !== 401 || req.url.includes('/auth/')) return res;
  const s = await refreshSession();
  if (!s) return res;
  retry.headers.set('Authorization', `Bearer ${s.accessToken}`);
  return fetch(retry);
};

export const api = createClient<paths>({ baseUrl: API_URL, fetch: fetchWithRefresh });
api.use(auth);

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
interface ErrorBody { error?: { code?: string; message?: string; details?: unknown } }

export function unwrap<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.error !== undefined || !r.response.ok) {
    const e = (r.error ?? {}) as ErrorBody;
    throw new ApiError(r.response.status, e.error?.code ?? 'ERROR', e.error?.message ?? 'Something went wrong. Please try again.', e.error?.details);
  }
  return r.data as T;
}

export function firstFieldError(err: unknown): string | null {
  if (!(err instanceof ApiError) || !Array.isArray(err.details)) return null;
  return (err.details as { message?: string }[])[0]?.message ?? null;
}

/** Multipart upload from a local file URI (voice note, photo). */
export async function uploadFile<T>(path: string, file: { uri: string; name: string; type: string }, fields: Record<string, string>): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (typeof window !== 'undefined' && file.uri.startsWith('blob:')) {
    form.append('file', await (await fetch(file.uri)).blob(), file.name); // web preview
  } else {
    form.append('file', file as unknown as Blob); // React Native FormData file descriptor
  }
  const res = await fetchWithRefresh(`${API_URL}${path}`, { method: 'POST', body: form, headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
  const body = (await res.json().catch(() => ({}))) as T & ErrorBody;
  if (!res.ok) throw new ApiError(res.status, body.error?.code ?? 'ERROR', body.error?.message ?? 'Upload failed', body.error?.details);
  return body;
}

export async function fileUrl(attachmentId: string) {
  return unwrap(await api.GET('/api/v1/files/{id}/url', { params: { path: { id: attachmentId } } })).url;
}
