import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Api from './api';

vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api/v1');

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

/** A fetch mock that answers GET /auth/csrf with a numbered token and everything else via `handler`. */
function mockFetch(handler: (url: string, init: RequestInit) => Response) {
  let issued = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input, init = {}) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.endsWith('/auth/csrf'))
      return Promise.resolve(json(200, { csrfToken: `t${++issued}` }));
    return Promise.resolve(handler(url, init));
  });
}

const headerOf = (init: RequestInit | undefined, name: string) =>
  new Headers(init?.headers).get(name);

// The CSRF token lives in module state, so each test gets a fresh module.
let mod: typeof Api;
beforeEach(async () => {
  vi.resetModules();
  mod = await import('./api');
});
afterEach(() => vi.restoreAllMocks());

describe('api()', () => {
  it('returns parsed JSON and sends credentials, without a CSRF round trip for reads', async () => {
    const fetchMock = mockFetch(() => json(200, { ok: true }));
    await expect(mod.api<{ ok: boolean }>('/things')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/things',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('sends JSON with the CSRF header on mutations, fetching the token once', async () => {
    const fetchMock = mockFetch(() => json(201, { id: '1' }));
    await mod.send('/things', 'POST', { a: 1 });
    await mod.send('/things', 'POST', { a: 2 });
    const calls = fetchMock.mock.calls.filter(
      ([u]) => !(u instanceof Request ? u.url : u.toString()).endsWith('/auth/csrf'),
    );
    expect(fetchMock.mock.calls.length - calls.length).toBe(1);
    for (const [, init] of calls) {
      expect(headerOf(init, 'content-type')).toBe('application/json');
      expect(headerOf(init, 'x-csrf-token')).toBe('t1');
    }
  });

  it('refreshes a rejected CSRF token and retries once', async () => {
    const fetchMock = mockFetch((_url, init) =>
      headerOf(init, 'x-csrf-token') === 't1'
        ? json(403, { error: { code: 'CSRF_TOKEN_INVALID', message: 'no' } })
        : json(200, { ok: true }),
    );
    await expect(mod.send('/things', 'POST', {})).resolves.toEqual({ ok: true });
    const last = fetchMock.mock.calls.at(-1)?.[1];
    expect(headerOf(last, 'x-csrf-token')).toBe('t2');
  });

  it('turns the error envelope into an ApiError', async () => {
    mockFetch(() =>
      json(409, { error: { code: 'CONFLICT', message: 'Already exists', details: { f: 1 } } }),
    );
    const err: unknown = await mod.api('/things').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(mod.ApiError);
    expect(err).toMatchObject({ status: 409, code: 'CONFLICT', message: 'Already exists' });
  });

  it('handles non-JSON failures', async () => {
    mockFetch(() => new Response('<html>', { status: 502 }));
    await expect(mod.api('/things')).rejects.toMatchObject({ status: 502, code: 'UNKNOWN_ERROR' });
  });

  it('returns undefined for 204', async () => {
    mockFetch(() => json(204));
    await expect(mod.send('/things', 'DELETE')).resolves.toBeUndefined();
  });
});

describe('expired sessions', () => {
  it('refreshes once for concurrent requests and retries each', async () => {
    let refreshed = false;
    const fetchMock = mockFetch((url) => {
      if (url.endsWith('/auth/refresh')) {
        refreshed = true;
        return json(200, { user: {} });
      }
      return refreshed
        ? json(200, { ok: true })
        : json(401, { error: { code: 'UNAUTHENTICATED', message: 'expired' } });
    });
    await expect(Promise.all([mod.api('/a'), mod.api('/b')])).resolves.toEqual([
      { ok: true },
      { ok: true },
    ]);
    const refreshCalls = fetchMock.mock.calls.filter(([u]) =>
      (u instanceof Request ? u.url : u.toString()).endsWith('/auth/refresh'),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it('does not try to refresh on sign-in endpoints', async () => {
    const fetchMock = mockFetch(() =>
      json(401, { error: { code: 'UNAUTHENTICATED', message: 'challenge expired' } }),
    );
    await expect(mod.send('/auth/2fa/challenge', 'POST', {})).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(
      fetchMock.mock.calls.some(([u]) =>
        (u instanceof Request ? u.url : u.toString()).endsWith('/auth/refresh'),
      ),
    ).toBe(false);
  });

  it('gives up with the original error when the refresh fails', async () => {
    mockFetch(() => json(401, { error: { code: 'UNAUTHENTICATED', message: 'expired' } }));
    await expect(mod.api('/a')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  });
});
