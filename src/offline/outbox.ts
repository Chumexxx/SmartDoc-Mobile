/**
 * Offline outbox. Messages and voice notes written without a connection are queued with a
 * client-generated idempotency key and sent in order when the network returns. The server
 * de-duplicates on that key, so a retry after a dropped response never creates a second message.
 *
 * Storage is injected so the queue logic can be unit-tested without SQLite.
 */
export interface OutboxItem {
  key: string;
  encounterId: string;
  kind: 'text' | 'voice' | 'image' | 'video';
  text?: string;
  fileUri?: string;
  mimeType?: string;
  durationSec?: number;
  createdAt: number;
  attempts: number;
}

export interface OutboxStore {
  all(): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  remove(key: string): Promise<void>;
}

export type Sender = (item: OutboxItem) => Promise<'sent' | 'retry' | 'drop'>;

export const MAX_ATTEMPTS = 8;

export class Outbox {
  private flushing: Promise<number> | null = null;
  constructor(private store: OutboxStore, private send: Sender) {}

  async enqueue(item: Omit<OutboxItem, 'createdAt' | 'attempts'>) {
    await this.store.put({ ...item, createdAt: Date.now(), attempts: 0 });
  }

  pending(encounterId?: string) {
    return this.store.all().then((xs) => xs.filter((x) => !encounterId || x.encounterId === encounterId).sort((a, b) => a.createdAt - b.createdAt));
  }

  /**
   * Sends queued items oldest-first, per consultation, stopping a consultation's queue at the first
   * item that must be retried so messages never arrive out of order. Returns how many were sent.
   */
  flush(): Promise<number> {
    this.flushing ??= (async () => {
      let sent = 0;
      const items = await this.pending();
      const blocked = new Set<string>();
      for (const item of items) {
        if (blocked.has(item.encounterId)) continue;
        let result: 'sent' | 'retry' | 'drop';
        try {
          result = await this.send(item);
        } catch {
          result = 'retry';
        }
        if (result === 'sent' || result === 'drop' || item.attempts + 1 >= MAX_ATTEMPTS) {
          await this.store.remove(item.key);
          if (result === 'sent') sent++;
        } else {
          await this.store.put({ ...item, attempts: item.attempts + 1 });
          blocked.add(item.encounterId);
        }
      }
      return sent;
    })().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }
}

/** In-memory store (tests, web preview). */
export class MemoryOutboxStore implements OutboxStore {
  private items = new Map<string, OutboxItem>();
  async all() { return [...this.items.values()]; }
  async put(i: OutboxItem) { this.items.set(i.key, i); }
  async remove(k: string) { this.items.delete(k); }
}
