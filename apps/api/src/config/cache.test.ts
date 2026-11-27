import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { createCache } from './cache.js';

/** Just the commands the cache uses, so a stand-in needs nothing else. */
const fakeRedis = (store = new Map<string, string>()) =>
  ({
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: string) => {
      store.set(key, value);
      return Promise.resolve('OK');
    },
    incr: (key: string) => {
      const next = Number(store.get(key) ?? '0') + 1;
      store.set(key, String(next));
      return Promise.resolve(next);
    },
  }) as unknown as Redis;

const brokenRedis = () =>
  ({
    get: () => Promise.reject(new Error('redis is down')),
    set: () => Promise.reject(new Error('redis is down')),
    incr: () => Promise.reject(new Error('redis is down')),
  }) as unknown as Redis;

describe('cache', () => {
  it('computes once, then serves the stored value', async () => {
    const cache = createCache(fakeRedis());
    const compute = vi.fn(() => Promise.resolve({ placed: 3 }));

    expect(await cache.through('college-1', 'summary', 300, compute)).toEqual({ placed: 3 });
    expect(await cache.through('college-1', 'summary', 300, compute)).toEqual({ placed: 3 });
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('keeps scopes and keys apart', async () => {
    const cache = createCache(fakeRedis());
    await cache.through('college-1', 'summary', 300, () => Promise.resolve('a'));

    expect(await cache.through('college-2', 'summary', 300, () => Promise.resolve('b'))).toBe('b');
    expect(await cache.through('college-1', 'breakdown', 300, () => Promise.resolve('c'))).toBe(
      'c',
    );
    expect(await cache.through('college-1', 'summary', 300, () => Promise.resolve('z'))).toBe('a');
  });

  it('recomputes everything in a scope after it is dropped', async () => {
    const cache = createCache(fakeRedis());
    await cache.through('college-1', 'summary', 300, () => Promise.resolve(1));
    await cache.drop('college-1');

    expect(await cache.through('college-1', 'summary', 300, () => Promise.resolve(2))).toBe(2);
  });

  // Figures must stay readable while Redis is unavailable: it is a cache, not the source.
  it('still answers when Redis fails, and dropping a scope does not throw', async () => {
    const cache = createCache(brokenRedis());
    const compute = vi.fn(() => Promise.resolve({ placed: 7 }));

    expect(await cache.through('college-1', 'summary', 300, compute)).toEqual({ placed: 7 });
    expect(await cache.through('college-1', 'summary', 300, compute)).toEqual({ placed: 7 });
    // Nothing can be stored, so every read recomputes rather than failing.
    expect(compute).toHaveBeenCalledTimes(2);
    await expect(cache.drop('college-1')).resolves.toBeUndefined();
  });
});
