import { cache } from '../offline/db';

/**
 * Wraps a query so the result is cached on the device, and the cached copy is returned when the network
 * call fails (offline, flaky signal). The cache is wiped on sign-out.
 */
export function cached<T>(key: readonly unknown[], fn: () => Promise<T>) {
  const name = key.map(String).join(':');
  return async (): Promise<T> => {
    try {
      const v = await fn();
      void cache.set(name, v);
      return v;
    } catch (e) {
      const c = await cache.get<T>(name);
      if (c !== null && c !== undefined) return c;
      throw e;
    }
  };
}
