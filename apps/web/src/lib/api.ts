import type { ApiErrorBody } from '@tnp/shared';
import { env } from './env';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const isErrorBody = (body: unknown): body is ApiErrorBody =>
  typeof body === 'object' &&
  body !== null &&
  'error' in body &&
  typeof (body as ApiErrorBody).error?.code === 'string';

const url = (path: string) => `${env.NEXT_PUBLIC_API_URL}${path}`;

// The CSRF token is kept in memory, not read from the cookie: in production the API sets that
// cookie on its own host, where this page cannot read it.
let csrfToken: string | undefined;
let csrfRequest: Promise<string> | undefined;

function freshCsrfToken() {
  csrfRequest ??= fetch(url('/auth/csrf'), { credentials: 'include' })
    .then((res) => res.json() as Promise<{ csrfToken: string }>)
    .then(({ csrfToken: token }) => (csrfToken = token))
    .finally(() => (csrfRequest = undefined));
  return csrfRequest;
}

/**
 * Calls the API with cookies, returns typed JSON, throws ApiError on any non-2xx response.
 * Mutations carry the CSRF header; a rejected token is refreshed and the request retried once.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const mutating = !['GET', 'HEAD'].includes((init.method ?? 'GET').toUpperCase());

  const send = async (token?: string) => {
    const headers = new Headers(init.headers);
    if (init.body !== undefined && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    if (token) headers.set('x-csrf-token', token);
    const res = await fetch(url(path), { ...init, headers, credentials: 'include' });
    const body: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined);
    return { res, body };
  };

  let { res, body } = await send(mutating ? (csrfToken ?? (await freshCsrfToken())) : undefined);
  if (
    mutating &&
    res.status === 403 &&
    isErrorBody(body) &&
    body.error.code === 'CSRF_TOKEN_INVALID'
  ) {
    ({ res, body } = await send(await freshCsrfToken()));
  }

  if (!res.ok) {
    if (isErrorBody(body)) {
      throw new ApiError(res.status, body.error.code, body.error.message, body.error.details);
    }
    throw new ApiError(res.status, 'UNKNOWN_ERROR', `Request failed with status ${res.status}`);
  }
  return body as T;
}

/** JSON body helper for mutations. */
export const send = <T>(path: string, method: 'POST' | 'PATCH' | 'DELETE', data?: unknown) =>
  api<T>(path, { method, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
