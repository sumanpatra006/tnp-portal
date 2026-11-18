import { afterEach, describe, expect, it, vi } from 'vitest';

vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api/v1');
const { api, ApiError } = await import('./api');

const respond = (status: number, body?: unknown) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));

afterEach(() => vi.restoreAllMocks());

describe('api()', () => {
  it('returns parsed JSON and sends credentials', async () => {
    const fetchMock = respond(200, { ok: true });
    await expect(api<{ ok: boolean }>('/things')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/things',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('sets a JSON content type when sending a body', async () => {
    const fetchMock = respond(201, { id: '1' });
    await api('/things', { method: 'POST', body: JSON.stringify({ a: 1 }) });
    const init = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json');
  });

  it('turns the error envelope into an ApiError', async () => {
    respond(409, { error: { code: 'CONFLICT', message: 'Already exists', details: { f: 1 } } });
    const err: unknown = await api('/things').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'CONFLICT', message: 'Already exists' });
  });

  it('handles non-JSON failures', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>', { status: 502 }));
    await expect(api('/things')).rejects.toMatchObject({ status: 502, code: 'UNKNOWN_ERROR' });
  });

  it('returns undefined for 204', async () => {
    respond(204);
    await expect(api('/things')).resolves.toBeUndefined();
  });
});
