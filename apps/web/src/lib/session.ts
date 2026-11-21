import type { AuthUser } from '@tnp/shared';
import { cookies } from 'next/headers';
import { env } from './env';

export type SessionState =
  | { status: 'signed-in'; user: AuthUser }
  | { status: 'setup-required' }
  /** No usable access token; the refresh cookie may still restore the session. */
  | { status: 'expired' };

/** Server components: GET from the API as the signed-in user; undefined on any error. */
export async function serverGet<T>(path: string): Promise<T | undefined> {
  const res = await fetch(`${env.NEXT_PUBLIC_API_URL}${path}`, {
    headers: { cookie: (await cookies()).toString() },
    cache: 'no-store',
  });
  return res.ok ? ((await res.json()) as T) : undefined;
}

/** Server components: the signed-in user, read from the API with the request's cookies. */
export async function readSession(): Promise<SessionState> {
  const res = await fetch(`${env.NEXT_PUBLIC_API_URL}/auth/me`, {
    headers: { cookie: (await cookies()).toString() },
    cache: 'no-store',
  });
  if (res.ok) return { status: 'signed-in', user: ((await res.json()) as { user: AuthUser }).user };
  const body = (await res.json().catch(() => undefined)) as
    { error?: { code?: string } } | undefined;
  if (body?.error?.code === 'TWO_FACTOR_SETUP_REQUIRED') return { status: 'setup-required' };
  return { status: 'expired' };
}
