import { Alert, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from './schema';
import { API_URL } from '../config';
import type { Me } from '../types/api';
import { ApiError, type ErrorBody } from './errors';
import { secure } from './secureStore';

/**
 * The HTTP client: session tokens, automatic refresh, the typed API client, uploads and downloads.
 * Endpoint calls live in src/services; screens never call this directly.
 */
export const API_ORIGIN = API_URL;
const REFRESH_KEY = 'sd.refresh';
let accessToken: string | null = null;
export const getAccessToken = () => accessToken;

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

/** Store a new session from login / two-step / refresh. Native clients receive the refresh token in the body. */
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

/** A file on the device (voice note, photo, video, screenshot). */
export interface LocalFile { uri: string; name: string; type: string }

/** Multipart upload from a local file URI. */
export async function uploadFile<T>(path: string, file: LocalFile, fields: Record<string, string> = {}): Promise<T> {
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

/**
 * Download an authenticated file (prescription PDF, data export) to the app's cache and open the system
 * share / viewer sheet. The copy is deleted from the cache afterwards.
 */
export async function shareAuthenticatedFile(path: string, filename: string, mimeType: string) {
  if (Platform.OS === 'web') {
    const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    window.open(URL.createObjectURL(await res.blob()), '_blank');
    return;
  }
  const target = `${FileSystem.cacheDirectory}${filename}`;
  const r = await FileSystem.downloadAsync(`${API_URL}${path}`, target, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (r.status !== 200) return Alert.alert('Download failed', 'Please try again.');
  await Sharing.shareAsync(r.uri, { mimeType, dialogTitle: filename });
  await FileSystem.deleteAsync(r.uri, { idempotent: true });
}
