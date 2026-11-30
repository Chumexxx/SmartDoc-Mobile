import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import { secure } from '../api/secureStore';
import { MemoryOutboxStore, Outbox, type OutboxItem, type OutboxStore } from './outbox';
import { ApiError, uploadFile, api, unwrap } from '../api/client';

/**
 * Local encrypted database (SQLCipher, key in SecureStore) holding the offline cache and outbox.
 * Cached health data is wiped on sign-out.
 */
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function db() {
  dbPromise ??= (async () => {
    const d = await SQLite.openDatabaseAsync('smartdoc.db');
    let key = await secure.get('sd.dbkey');
    if (!key) {
      key = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
      await secure.set('sd.dbkey', key);
    }
    await d.execAsync(`PRAGMA key = '${key}';`); // hex key from a CSPRNG; no user input reaches this string
    await d.execAsync(`
      CREATE TABLE IF NOT EXISTS cache (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL, updatedAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS outbox (key TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL);
    `);
    return d;
  })();
  return dbPromise;
}

const web = Platform.OS === 'web';
const memCache = new Map<string, string>();

export const cache = {
  async get<T>(k: string): Promise<T | null> {
    if (web) return memCache.has(k) ? (JSON.parse(memCache.get(k)!) as T) : null;
    const row = await (await db()).getFirstAsync<{ v: string }>('SELECT v FROM cache WHERE k = ?', k);
    return row ? (JSON.parse(row.v) as T) : null;
  },
  async set(k: string, v: unknown) {
    if (web) return void memCache.set(k, JSON.stringify(v));
    await (await db()).runAsync('INSERT OR REPLACE INTO cache (k, v, updatedAt) VALUES (?, ?, ?)', k, JSON.stringify(v), Date.now());
  },
  async clear() {
    memCache.clear();
    if (!web) await (await db()).execAsync('DELETE FROM cache; DELETE FROM outbox;');
  },
};

class SqliteOutboxStore implements OutboxStore {
  async all() {
    const rows = await (await db()).getAllAsync<{ json: string }>('SELECT json FROM outbox');
    return rows.map((r) => JSON.parse(r.json) as OutboxItem);
  }
  async put(i: OutboxItem) {
    await (await db()).runAsync('INSERT OR REPLACE INTO outbox (key, json) VALUES (?, ?)', i.key, JSON.stringify(i));
  }
  async remove(k: string) {
    await (await db()).runAsync('DELETE FROM outbox WHERE key = ?', k);
  }
}

/** Network errors → retry later; 4xx (e.g. consultation closed) → drop; 5xx → retry. */
export const outbox = new Outbox(web ? new MemoryOutboxStore() : new SqliteOutboxStore(), async (item) => {
  try {
    if (item.kind === 'text') {
      unwrap(await api.POST('/api/v1/encounters/{id}/messages', { params: { path: { id: item.encounterId } }, body: { text: item.text!, idempotencyKey: item.key } }));
    } else {
      await uploadFile(`/api/v1/encounters/${item.encounterId}/attachments`, { uri: item.fileUri!, name: item.kind === 'voice' ? 'voice-note.m4a' : item.kind === 'video' ? 'video.mp4' : 'photo.jpg', type: item.mimeType ?? 'application/octet-stream' }, {
        kind: item.kind,
        idempotencyKey: item.key,
        ...(item.durationSec ? { durationSec: String(item.durationSec) } : {}),
      });
    }
    return 'sent';
  } catch (e) {
    if (e instanceof ApiError) return e.status >= 500 || e.status === 429 ? 'retry' : 'drop';
    return 'retry';
  }
});
