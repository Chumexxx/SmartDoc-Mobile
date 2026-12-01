import { cached } from '../src/hooks/offline';

const mockStore = new Map<string, unknown>();
jest.mock('../src/offline/db', () => ({
  cache: {
    get: async (k: string) => (mockStore.has(k) ? mockStore.get(k) : null),
    set: async (k: string, v: unknown) => void mockStore.set(k, v),
  },
}));

beforeEach(() => mockStore.clear());

describe('cached queries (offline fallback)', () => {
  it('returns fresh data and keeps a copy on the device', async () => {
    const data = await cached(['encounters', 'open'], async () => [{ id: 'a' }])();
    expect(data).toEqual([{ id: 'a' }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockStore.get('encounters:open')).toEqual([{ id: 'a' }]);
  });

  it('falls back to the last copy when the network call fails', async () => {
    mockStore.set('messages:e1', [{ id: 'm1' }]);
    const data = await cached(['messages', 'e1'], async () => { throw new Error('offline'); })();
    expect(data).toEqual([{ id: 'm1' }]);
  });

  it('rethrows when there is nothing cached', async () => {
    await expect(cached(['prescriptions'], async () => { throw new Error('offline'); })()).rejects.toThrow('offline');
  });
});
