import type { Request } from 'express';
import { rateLimit as expressRateLimit, ipKeyGenerator } from 'express-rate-limit';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import { AppError } from '../utils/AppError.js';

/** Sends one raw Redis command, e.g. `(...args) => redis.call(...args)` with ioredis. */
export type SendCommand = (...args: string[]) => Promise<RedisReply>;
type LimitOptions = { windowMs: number; max: number; key: (req: Request) => string };

const emailOf = (req: Request) => {
  const email: unknown = (req.body as Record<string, unknown> | undefined)?.email;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
};

/** Rate limiters whose counters live in Redis, so every API instance shares them. */
export function createRateLimiters(sendCommand: SendCommand) {
  const rateLimit = (name: string, { windowMs, max, key }: LimitOptions) =>
    expressRateLimit({
      windowMs,
      limit: max,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: key,
      store: new RedisStore({ sendCommand, prefix: `rl:${name}:` }),
      handler: (_req, _res, next) => {
        next(new AppError('RATE_LIMITED', 429, 'Too many attempts. Try again later.'));
      },
    });

  return {
    rateLimit,
    /** Sign-in style endpoints: 5 attempts per 15 minutes for each IP and email pair. */
    authLimiter: rateLimit('auth', {
      windowMs: 15 * 60_000,
      max: 5,
      key: (req) => `${ipKeyGenerator(req.ip ?? '')}:${emailOf(req)}`,
    }),
  };
}
