import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import cookieParser from 'cookie-parser';
import express, { type RequestHandler } from 'express';
import { Redis } from 'ioredis';
import type { RedisReply } from 'rate-limit-redis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { AuthRepository } from '../modules/auth/auth.repository.js';
import { createTokenService } from '../modules/auth/token.service.js';
import { authenticate } from './authenticate.js';
import { authorize } from './authorize.js';
import { csrfProtection, issueCsrfToken } from './csrf.js';
import { errorHandler } from './errorHandler.js';
import { createRateLimiters } from './rateLimit.js';
import { tenantContext } from './tenantContext.js';
import { validate } from './validate.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const tokens = createTokenService(
  {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    issuer: 'tnp-api',
    audience: 'tnp-web',
  },
  {} as AuthRepository,
);
const access = (role: 'STUDENT' | 'TNP_OFFICER' | 'SUPER_ADMIN', iid: string | null = 'inst_1') =>
  `access_token=${tokens.signAccess({ sub: 'user_1', iid, role, permsV: 1 })}`;

/** A tiny app: the given middleware on `path`, then a handler that echoes what it saw. */
function app(path: string, ...middleware: RequestHandler[]) {
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.all(path, ...middleware, (req, res) => {
    res.json({ user: req.user, body: req.body as unknown, query: req.query, params: req.params });
  });
  a.use(errorHandler(true));
  return a;
}

const code = (res: request.Response) => (res.body as { error?: { code: string } }).error?.code;

describe('authenticate', () => {
  const a = app('/me', authenticate(tokens));

  it('sets req.user from a valid access token', async () => {
    const res = await request(a).get('/me').set('Cookie', access('TNP_OFFICER'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      user: { id: 'user_1', role: 'TNP_OFFICER', institutionId: 'inst_1' },
    });
  });

  it.each([
    ['no cookie', undefined],
    ['a garbage token', 'access_token=not.a.jwt'],
  ])('answers 401 UNAUTHENTICATED with %s', async (_, cookie) => {
    const req = request(a).get('/me');
    const res = await (cookie ? req.set('Cookie', cookie) : req);
    expect(res.status).toBe(401);
    expect(code(res)).toBe('UNAUTHENTICATED');
  });
});

describe('tenantContext', () => {
  let tenant = '';
  let other = '';
  beforeAll(async () => {
    [tenant, other] = await Promise.all([createTestTenant(), createTestTenant()]);
  });
  afterAll(() => dropTenants([tenant, other]));

  const seen = (path: string) =>
    app(path, authenticate(tokens), tenantContext, (async (req, res) => {
      res.json({
        institutions: (await req.db?.institution.findMany({ select: { id: true } }))?.length,
      });
    }) as RequestHandler);

  it('scopes req.db to the user institution', async () => {
    const res = await request(seen('/api/v1/drives'))
      .get('/api/v1/drives')
      .set('Cookie', access('TNP_OFFICER', tenant));
    expect(res.body).toEqual({ institutions: 1 });
  });

  it('gives the platform admin an unscoped client on platform routes only', async () => {
    const platform = await request(seen('/api/v1/platform/institutions'))
      .get('/api/v1/platform/institutions?x=1')
      .set('Cookie', access('SUPER_ADMIN', null));
    // A scoped client sees exactly one; other test files add and drop colleges meanwhile, so the
    // exact total is not stable.
    expect((platform.body as { institutions: number }).institutions).toBeGreaterThan(1);

    const elsewhere = await request(seen('/api/v1/drives'))
      .get('/api/v1/drives')
      .set('Cookie', access('SUPER_ADMIN', null));
    expect(elsewhere.status).toBe(403);
    expect(code(elsewhere)).toBe('FORBIDDEN');

    const lookalike = await request(seen('/api/v1/platformx'))
      .get('/api/v1/platformx')
      .set('Cookie', access('SUPER_ADMIN', null));
    expect(lookalike.status).toBe(403);
  });

  it('answers 401 without a signed-in user', async () => {
    const res = await request(app('/x', tenantContext)).get('/x');
    expect(res.status).toBe(401);
  });
});

describe('authorize', () => {
  const guarded = (...p: Parameters<typeof authorize>) =>
    app('/x', authenticate(tokens), authorize(...p));

  it('allows a role that has every permission', async () => {
    const res = await request(guarded('drive:create', 'offer:manage'))
      .get('/x')
      .set('Cookie', access('TNP_OFFICER'));
    expect(res.status).toBe(200);
  });

  it('answers 403 FORBIDDEN when any permission is missing', async () => {
    const res = await request(guarded('drive:create', 'staff:manage'))
      .get('/x')
      .set('Cookie', access('TNP_OFFICER'));
    expect(res.status).toBe(403);
    expect(code(res)).toBe('FORBIDDEN');
    const student = await request(guarded('drive:create'))
      .get('/x')
      .set('Cookie', access('STUDENT'));
    expect(student.status).toBe(403);
  });

  it('answers 401 when nobody is signed in', async () => {
    const res = await request(app('/x', authorize('drive:create'))).get('/x');
    expect(res.status).toBe(401);
  });
});

describe('validate', () => {
  const a = app(
    '/drives/:id',
    validate({
      params: z.object({ id: z.string().min(3) }),
      query: z.object({ limit: z.coerce.number().int().max(100).default(20) }),
      body: z.object({ name: z.string().trim().min(1) }),
    }),
  );

  it('replaces body, query and params with the parsed values', async () => {
    const res = await request(a).post('/drives/abc?limit=50').send({ name: '  Infosys  ' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      body: { name: 'Infosys' },
      query: { limit: 50 },
      params: { id: 'abc' },
    });
    const defaults = await request(a).post('/drives/abc').send({ name: 'x' });
    expect(defaults.body).toMatchObject({ query: { limit: 20 } });
  });

  it.each([
    ['an unknown body key', '/drives/abc', { name: 'x', institutionId: 'other' }],
    ['an unknown query key', '/drives/abc?sort=evil', { name: 'x' }],
    ['an invalid body', '/drives/abc', { name: '' }],
    ['an invalid query value', '/drives/abc?limit=1000', { name: 'x' }],
    ['an invalid param', '/drives/ab', { name: 'x' }],
    ['a missing body', '/drives/abc', undefined],
  ])('rejects %s with 400 VALIDATION_FAILED', async (_, url, body) => {
    const res = await request(a).post(url).send(body);
    expect(res.status).toBe(400);
    expect(code(res)).toBe('VALIDATION_FAILED');
  });
});

describe('csrf', () => {
  const a = express();
  a.use(cookieParser());
  a.get('/api/v1/auth/csrf', issueCsrfToken(true));
  a.all('/api/v1/thing', csrfProtection, (_req, res) => {
    res.json({ ok: true });
  });
  a.use(errorHandler(true));

  it('issues a readable csrf_token cookie matching the body', async () => {
    const res = await request(a).get('/api/v1/auth/csrf');
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0] ?? '';
    const { csrfToken } = res.body as { csrfToken: string };
    expect(cookie).toContain(`csrf_token=${csrfToken}`);
    expect(cookie).not.toContain('HttpOnly');
    expect(cookie).toMatch(/Secure; SameSite=Lax/);
  });

  it('lets safe methods through without a token', async () => {
    expect((await request(a).get('/api/v1/thing')).status).toBe(200);
  });

  it('accepts a mutation whose header matches the cookie', async () => {
    const res = await request(a)
      .post('/api/v1/thing')
      .set('Cookie', 'csrf_token=abc123')
      .set('X-CSRF-Token', 'abc123');
    expect(res.status).toBe(200);
  });

  it.each([
    ['no token at all', {}],
    ['a header but no cookie', { 'X-CSRF-Token': 'abc123' }],
    ['a cookie but no header', { Cookie: 'csrf_token=abc123' }],
    ['a mismatched header', { Cookie: 'csrf_token=abc123', 'X-CSRF-Token': 'abc124' }],
  ])('rejects a mutation with %s', async (_, headers) => {
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      const res = await request(a)[method]('/api/v1/thing').set(headers);
      expect(res.status).toBe(403);
      expect(code(res)).toBe('CSRF_TOKEN_INVALID');
    }
  });
});

describe('rate limiting (redis)', () => {
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  const sendCommand = (...args: string[]) =>
    redis.call(args[0] ?? '', ...args.slice(1)) as Promise<RedisReply>;
  afterAll(() => redis.quit());

  it('authLimiter allows 5 attempts per IP and email, then answers 429 RATE_LIMITED', async () => {
    const { authLimiter } = createRateLimiters(sendCommand);
    const a = app('/login', authLimiter);
    const email = `${randomUUID()}@example.test`;
    for (let i = 0; i < 5; i += 1) {
      expect((await request(a).post('/login').send({ email })).status).toBe(200);
    }
    const blocked = await request(a).post('/login').send({ email: email.toUpperCase() });
    expect(blocked.status).toBe(429);
    expect(code(blocked)).toBe('RATE_LIMITED');
    expect(blocked.headers.ratelimit).toBeDefined();

    const otherEmail = await request(a)
      .post('/login')
      .send({ email: `x${email}` });
    expect(otherEmail.status).toBe(200);
  });

  it('rateLimit builds named limiters with their own counters', async () => {
    const { rateLimit } = createRateLimiters(sendCommand);
    const name = randomUUID();
    const a = app('/apply', rateLimit(name, { windowMs: 60_000, max: 1, key: () => 'k' }));
    expect((await request(a).post('/apply')).status).toBe(200);
    expect((await request(a).post('/apply')).status).toBe(429);
    const b = app('/apply', rateLimit(randomUUID(), { windowMs: 60_000, max: 1, key: () => 'k' }));
    expect((await request(b).post('/apply')).status).toBe(200);
  });
});
