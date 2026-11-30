import { MemoryOutboxStore, Outbox, MAX_ATTEMPTS, type OutboxItem } from '../src/offline/outbox';

const item = (key: string, encounterId = 'e1', text = key) => ({ key, encounterId, kind: 'text' as const, text });

describe('offline outbox', () => {
  it('sends queued messages oldest first and empties the queue', async () => {
    const sent: string[] = [];
    const store = new MemoryOutboxStore();
    const box = new Outbox(store, async (i) => { sent.push(i.key); return 'sent'; });
    await box.enqueue(item('a'));
    await new Promise((r) => setTimeout(r, 2));
    await box.enqueue(item('b'));
    expect(await box.flush()).toBe(2);
    expect(sent).toEqual(['a', 'b']);
    expect(await box.pending()).toHaveLength(0);
  });

  it('stops a consultation queue at the first failure so order is preserved, but keeps other consultations moving', async () => {
    const sent: string[] = [];
    const box = new Outbox(new MemoryOutboxStore(), async (i: OutboxItem) => {
      if (i.key === 'a1') return 'retry';
      sent.push(i.key);
      return 'sent';
    });
    await box.enqueue(item('a1', 'A'));
    await new Promise((r) => setTimeout(r, 2));
    await box.enqueue(item('a2', 'A'));
    await box.enqueue(item('b1', 'B'));
    await box.flush();
    expect(sent).toEqual(['b1']); // a2 waits behind a1
    const left = await box.pending('A');
    expect(left.map((x) => x.key)).toEqual(['a1', 'a2']);
    expect(left[0]!.attempts).toBe(1);
  });

  it('keeps the same idempotency key across retries (server de-duplicates)', async () => {
    const keys: string[] = [];
    let fail = true;
    const box = new Outbox(new MemoryOutboxStore(), async (i) => { keys.push(i.key); if (fail) { fail = false; throw new Error('network'); } return 'sent'; });
    await box.enqueue(item('k1'));
    await box.flush();
    await box.flush();
    expect(keys).toEqual(['k1', 'k1']);
  });

  it('drops items the server rejects and gives up after MAX_ATTEMPTS', async () => {
    const box = new Outbox(new MemoryOutboxStore(), async (i) => (i.key === 'bad' ? 'drop' : 'retry'));
    await box.enqueue(item('bad', 'X'));
    await box.enqueue(item('stuck', 'Y'));
    await box.flush();
    expect((await box.pending()).map((x) => x.key)).toEqual(['stuck']);
    for (let n = 1; n < MAX_ATTEMPTS; n++) await box.flush();
    expect(await box.pending()).toHaveLength(0);
  });

  it('does not run two flushes at once', async () => {
    let calls = 0;
    const box = new Outbox(new MemoryOutboxStore(), async () => { calls++; await new Promise((r) => setTimeout(r, 10)); return 'sent'; });
    await box.enqueue(item('x'));
    await Promise.all([box.flush(), box.flush()]);
    expect(calls).toBe(1);
  });
});
