/**
 * Stand-ins for the parts of the app that need a real phone: secure storage, the encrypted SQLite database,
 * fonts, Sentry, calls (WebRTC) and the realtime socket. Everything else (screens, navigation, services, the
 * offline cache and outbox logic) runs for real.
 */

/** Keychain / Keystore contents. */
export const secureItems = new Map<string, string>();

/** The parts of SQLite that src/offline/db.ts uses, kept in memory. */
export const sqliteTables = { cache: new Map<string, string>(), outbox: new Map<string, string>() };
export const fakeDatabase = {
  execAsync: async (sql: string) => {
    if (/DELETE FROM cache/.test(sql)) sqliteTables.cache.clear();
    if (/DELETE FROM outbox/.test(sql)) sqliteTables.outbox.clear();
  },
  getFirstAsync: async (_sql: string, k: string) => (sqliteTables.cache.has(k) ? { v: sqliteTables.cache.get(k)! } : null),
  getAllAsync: async () => [...sqliteTables.outbox.values()].map((json) => ({ json })),
  runAsync: async (sql: string, ...args: string[]) => {
    if (sql.includes('INTO cache')) sqliteTables.cache.set(args[0]!, args[1]!);
    else if (sql.includes('INTO outbox')) sqliteTables.outbox.set(args[0]!, args[1]!);
    else if (sql.includes('DELETE FROM outbox')) sqliteTables.outbox.delete(args[0]!);
  },
};

/** The realtime socket. Tests push server events with `emitFromServer`. */
type Fn = (...a: unknown[]) => void;
export class FakeSocket {
  handlers = new Map<string, Set<Fn>>();
  emitted: { event: string; args: unknown[] }[] = [];
  connected = true;
  on(event: string, fn: Fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(fn);
    return this;
  }
  off(event: string, fn?: Fn) {
    if (fn) this.handlers.get(event)?.delete(fn);
    else this.handlers.delete(event);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    this.emitted.push({ event, args });
    const ack = args.at(-1);
    if (typeof ack === 'function') (ack as Fn)({ ok: true });
    return this;
  }
  timeout() {
    return this;
  }
  disconnect() {
    this.connected = false;
    return this;
  }
  listensTo(event: string) {
    return (this.handlers.get(event)?.size ?? 0) > 0;
  }
  emitFromServer(event: string, payload: unknown) {
    this.handlers.get(event)?.forEach((fn) => fn(payload));
  }
  reset() {
    this.handlers.clear();
    this.emitted = [];
    this.connected = true;
  }
}
export const fakeSocket = new FakeSocket();

/** Microphone, speakers, camera roll and text-to-speech. Tests read and steer these. */
export const media = {
  recorder: { uri: 'file:///voice-note.m4a' as string | null, prepareToRecordAsync: jest.fn(async () => undefined), record: jest.fn(), stop: jest.fn(async () => undefined) },
  micAllowed: true,
  /** A real phone (not a simulator), and whether notifications are allowed. */
  isDevice: false,
  notificationsAllowed: true,
  /** What the photo picker returns next; null means the person cancelled. */
  nextPick: null as null | { uri: string; mimeType: string; type: 'image' | 'video'; fileName?: string },
  spoken: [] as string[],
  played: [] as string[],
  reset() {
    this.recorder.uri = 'file:///voice-note.m4a';
    this.recorder.prepareToRecordAsync.mockClear();
    this.recorder.record.mockClear();
    this.recorder.stop.mockClear();
    this.micAllowed = true;
    this.isDevice = false;
    this.notificationsAllowed = true;
    this.nextPick = null;
    this.spoken = [];
    this.played = [];
  },
};
