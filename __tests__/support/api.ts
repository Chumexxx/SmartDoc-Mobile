import spec from '../fixtures/openapi.json';
import { API_URL } from '../../src/config';

/**
 * A fake SmartDoc API in place of `fetch`. Tests answer the requests they care about with `respond`; with
 * `useGeneratedApi()` everything else gets data generated from the backend's own API description
 * (__tests__/fixtures/openapi.json, copied by `npm run api:types`). Requests for routes the API doesn't have
 * always fail, and any request nobody answered fails the test.
 */
/** The app's own API address (whatever it is configured to), so the tests need no extra setup. */
export const API = API_URL;

export type Call = { body: unknown; params: Record<string, string>; url: URL; headers: Headers };
type Answer = ((call: Call) => unknown) | Record<string, unknown> | unknown[] | string | number | boolean | null;
interface Route { method: string; re: RegExp; keys: string[]; answer: Answer; status: number; calls: Call[] }

let routes: Route[] = [];
let generated = false;
export const unhandled: string[] = [];

/** Answer `method path` (":name" segments match anything) with `body`. Returns the calls made, newest last. */
export function respond(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body: Answer, status = 200) {
  const keys: string[] = [];
  const re = new RegExp(`^${path.replace(/:([a-zA-Z]+)/g, (_, k: string) => (keys.push(k), '([^/]+)'))}$`);
  const route: Route = { method: method.toUpperCase(), re, keys, answer: body, status, calls: [] };
  routes.unshift(route); // the latest answer wins
  return route.calls;
}

/** An API error in SmartDoc's shape. */
export const apiError = (message: string, code = 'BAD_REQUEST', details?: unknown) => ({ error: { code, message, details } });

export function useGeneratedApi() {
  generated = true;
}

export function resetApi() {
  routes = [];
  generated = false;
  unhandled.length = 0;
}

/** Uploads are wrapped in a Request on the way out; remember their form data so tests can read the fields. */
const formBodies = new WeakMap<object, FormData>();
const BaseRequest = globalThis.Request;
class RecordingRequest extends BaseRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, init);
    const form = init?.body instanceof FormData ? init.body : input instanceof Request ? formBodies.get(input) : undefined;
    if (form) formBodies.set(this, form);
  }
}
globalThis.Request = RecordingRequest as typeof Request;

const json = (body: unknown, status: number) => new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { 'Content-Type': 'application/json' } });

export const fakeFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin !== API) throw new TypeError(`Network request failed (${req.url})`);
  let body: unknown;
  const contentType = req.headers.get('Content-Type') ?? '';
  const formData = init?.body instanceof FormData ? init.body : formBodies.get(req);
  if (formData || contentType.includes('multipart')) body = formData ?? 'multipart';
  else {
    const text = await req.text().catch(() => '');
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = text;
    }
  }
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = r.re.exec(url.pathname);
    if (!m) continue;
    const call: Call = { body, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)])), url, headers: req.headers };
    r.calls.push(call);
    return json(typeof r.answer === 'function' ? (r.answer as (c: Call) => unknown)(call) : r.answer, r.status);
  }
  if (generated) {
    const res = sampleResponse(req.method, url.pathname);
    if (res) return json(res.body, res.status);
    unhandled.push(`${req.method} ${url.pathname} (not an API route)`);
    return json({ error: { code: 'NOT_FOUND', message: `No such API route: ${req.method} ${url.pathname}` } }, 404);
  }
  unhandled.push(`${req.method} ${url.pathname}`);
  return json({ error: { code: 'NOT_FOUND', message: `Unhandled in test: ${req.method} ${url.pathname}` } }, 404);
});

// ─── Generated answers from the API description ───────────────────────────

type Schema = {
  type?: string | string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  enum?: unknown[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
  format?: string;
  minimum?: number;
  const?: unknown;
};

const NOW = new Date('2026-12-01T09:00:00Z');
let seq = 0;
const primaryType = (t: Schema['type']) => (Array.isArray(t) ? t.find((x) => x !== 'null') : t);

export function sample(schema: Schema | undefined, key = '', depth = 0): unknown {
  if (!schema || depth > 8) return null;
  if (schema.const !== undefined) return schema.const;
  if (schema.allOf) return Object.assign({}, ...schema.allOf.map((s) => sample(s, key, depth + 1) as object));
  const options = schema.anyOf ?? schema.oneOf;
  if (options) return sample(options.find((o) => primaryType(o.type) !== 'null') ?? options[0], key, depth + 1);
  if (schema.enum) return schema.enum.find((v) => v !== null) ?? null;
  const type = primaryType(schema.type) ?? (schema.properties ? 'object' : undefined);
  switch (type) {
    case 'object':
      return schema.properties ? Object.fromEntries(Object.entries(schema.properties).map(([k, s]) => [k, sample(s, k, depth + 1)])) : {};
    case 'array':
      return [sample(schema.items, key, depth + 1), sample(schema.items, key, depth + 1)];
    case 'integer':
    case 'number':
      return /kobo|amount|fee/i.test(key) ? 500000 : /pct|rate|share/i.test(key) ? 0.5 : Math.max(schema.minimum ?? 0, 3);
    case 'boolean':
      return /^(can|enabled|available|active|verified|remindersEnabled)/i.test(key);
    case 'string': {
      const k = key.toLowerCase();
      if (schema.format === 'date-time' || /at$|date|since|until|expires|due/.test(k)) return new Date(NOW.getTime() - 3_600_000).toISOString();
      if (schema.format === 'email' || k.includes('email')) return 'person@test.ng';
      if (schema.format === 'uuid' || k === 'id' || k.endsWith('id')) return `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
      if (/url|link|href/.test(k)) return 'http://api.test/link';
      if (k.includes('phone')) return '+2348012345678';
      if (k === 'firstname') return 'Ada';
      if (k === 'lastname') return 'Eze';
      if (k.includes('name')) return 'Lagos General';
      if (k === 'reference') return 'SD-7K3QX9';
      if (k === 'slug') return 'getting-started';
      if (/body|text|message|note|summary|description|content|reply/.test(k)) return 'Sample text';
      if (k === 'title' || k === 'subject') return 'Sample title';
      return key || 'value';
    }
    default:
      return null;
  }
}

type Op = { responses: Record<string, { content?: Record<string, { schema: Schema }> }> };
const specRoutes = Object.entries((spec as unknown as { paths: Record<string, Record<string, Op>> }).paths).map(([path, ops]) => ({
  re: new RegExp(`^${path.replace(/\{[^}]+\}/g, '[^/]+')}$`),
  ops,
}));

export function sampleResponse(method: string, pathname: string): { status: number; body: unknown } | undefined {
  const op = specRoutes.find((r) => r.re.test(pathname))?.ops[method.toLowerCase()];
  if (!op) return undefined;
  const [status, res] = Object.entries(op.responses).find(([s]) => s.startsWith('2')) ?? ['200', undefined];
  const schema = res?.content?.['application/json']?.schema;
  return { status: Number(status), body: schema ? sample(schema) : {} };
}

/** The text fields of a multipart upload (React Native's FormData keeps them as parts). */
export function formFields(body: unknown): Record<string, unknown> {
  const b = body as { getParts?: () => { fieldName: string; string?: string }[]; entries?: () => Iterable<[string, unknown]> };
  if (b?.getParts) return Object.fromEntries(b.getParts().map((p) => [p.fieldName, p.string ?? p]));
  if (b?.entries) return Object.fromEntries(b.entries());
  return {};
}
