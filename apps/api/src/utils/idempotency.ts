import { AppError } from './AppError.js';
import type { SendCommand } from '../middleware/rateLimit.js';

const DAY_SECONDS = 86_400;
const WAIT_MS = 100;
const MAX_WAITS = 100;

type Stored<T> =
  | { state: 'pending'; fingerprint: string }
  | { state: 'done'; fingerprint: string; status: number; body: T };

/**
 * Runs a request once per Idempotency-Key: a repeat with the same key (and the same body) gets
 * the first answer again for 24 hours, even when it arrives while the first is still running.
 * A failed first try frees the key, so the client can try again.
 */
export function createIdempotency(sendCommand: SendCommand) {
  return async function once<T>(
    scope: string,
    key: string,
    fingerprint: string,
    run: () => Promise<{ status: number; body: T }>,
  ): Promise<{ status: number; body: T }> {
    const redisKey = `idem:${scope}:${key}`;
    for (let waits = 0; waits <= MAX_WAITS; waits++) {
      const pending: Stored<T> = { state: 'pending', fingerprint };
      const claimed = await sendCommand(
        'SET',
        redisKey,
        JSON.stringify(pending),
        'NX',
        'EX',
        String(DAY_SECONDS),
      );
      if (claimed === 'OK') {
        try {
          const result = await run();
          const done: Stored<T> = { state: 'done', fingerprint, ...result };
          await sendCommand('SET', redisKey, JSON.stringify(done), 'EX', String(DAY_SECONDS));
          return result;
        } catch (err) {
          await sendCommand('DEL', redisKey);
          throw err;
        }
      }
      const raw = await sendCommand('GET', redisKey);
      if (typeof raw === 'string') {
        const stored = JSON.parse(raw) as Stored<T>;
        if (stored.fingerprint !== fingerprint) {
          throw new AppError(
            'IDEMPOTENCY_KEY_REUSED',
            422,
            'This Idempotency-Key was used for a different request.',
          );
        }
        if (stored.state === 'done') return { status: stored.status, body: stored.body };
      }
      await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
    }
    throw new AppError('CONFLICT', 409, 'The same request is still running. Try again shortly.');
  };
}

export type Idempotency = ReturnType<typeof createIdempotency>;
