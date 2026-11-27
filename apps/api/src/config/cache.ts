import type { Redis } from 'ioredis';

/**
 * A short-lived read cache for figures that are expensive to compute and cheap to recompute.
 *
 * Each scope carries a version counter, so dropping a scope is one INCR instead of scanning for
 * keys. Redis being unavailable must never fail a read: every call falls through to the source.
 */
export type Cache = {
  through: <T>(
    scope: string,
    key: string,
    ttlSeconds: number,
    compute: () => Promise<T>,
  ) => Promise<T>;
  /** Makes everything cached under `scope` unreachable. */
  drop: (scope: string) => Promise<void>;
};

const versionKey = (scope: string) => `cache:version:${scope}`;

export function createCache(redis: Redis): Cache {
  const quietly = async <T>(op: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await op();
    } catch {
      return undefined;
    }
  };

  return {
    through: async <T>(
      scope: string,
      key: string,
      ttlSeconds: number,
      compute: () => Promise<T>,
    ) => {
      const version = (await quietly(() => redis.get(versionKey(scope)))) ?? '0';
      const full = `cache:${scope}:${version}:${key}`;
      const hit = await quietly(() => redis.get(full));
      // Values are only ever written by this app, so a hit needs no re-validation.
      if (hit) return JSON.parse(hit) as T;
      const value = await compute();
      await quietly(() => redis.set(full, JSON.stringify(value), 'EX', ttlSeconds));
      return value;
    },

    drop: async (scope: string) => {
      // The counter outlives the entries it versions, so it is set without an expiry.
      await quietly(() => redis.incr(versionKey(scope)));
    },
  };
}
