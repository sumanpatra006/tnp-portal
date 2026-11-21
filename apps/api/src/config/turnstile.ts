import { z } from 'zod';

export type Turnstile = { verify: (token: string, ip: string | undefined) => Promise<boolean> };

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const outcome = z.object({ success: z.boolean() });

/** Checks a Cloudflare Turnstile token on the server; any failure to reach Cloudflare counts as a fail. */
export function createTurnstile(secret: string): Turnstile {
  return {
    async verify(token, ip) {
      try {
        const res = await fetch(SITEVERIFY, {
          method: 'POST',
          body: new URLSearchParams({ secret, response: token, ...(ip && { remoteip: ip }) }),
          signal: AbortSignal.timeout(5000),
        });
        const parsed = outcome.safeParse(await res.json());
        return parsed.success && parsed.data.success;
      } catch {
        return false;
      }
    },
  };
}
