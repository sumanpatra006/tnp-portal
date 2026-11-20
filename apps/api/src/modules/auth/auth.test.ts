import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import argon2 from 'argon2';
import type { Express } from 'express';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import type { RedisReply } from 'rate-limit-redis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { apiRoutes } from '../../routes.js';
import { passwordService } from './password.service.js';

const PASSWORD = 'correct horse battery staple';
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });

const app = createApp({
  logger: pino({ level: 'silent' }),
  webOrigin: 'http://localhost:3000',
  isProduction: false,
  healthChecks: { postgres: () => Promise.resolve(), redis: () => Promise.resolve() },
  api: apiRoutes({
    isProduction: false,
    sendCommand: (command, ...args) => redis.call(command, ...args) as Promise<RedisReply>,
    jwt: {
      privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
      issuer: 'tnp-api',
      audience: 'tnp-web',
    },
  }),
});

/** A browser stand-in: keeps cookies (Secure ones too) and sends the CSRF header. */
class Browser {
  cookies = new Map<string, string>();
  constructor(
    private readonly target: Express,
    private readonly ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`,
  ) {}

  private keep(res: request.Response) {
    for (const line of ([] as string[]).concat(res.headers['set-cookie'] ?? [])) {
      const [pair = ''] = line.split(';');
      const [name = '', ...rest] = pair.split('=');
      const value = rest.join('=');
      if (!value || line.includes('Expires=Thu, 01 Jan 1970')) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async send(method: 'get' | 'post' | 'delete', path: string, body?: object) {
    if (method !== 'get' && !this.cookies.has('csrf_token'))
      await this.send('get', '/api/v1/auth/csrf');
    const agent = request(this.target);
    const req = agent[method](path)
      .set('X-Forwarded-For', this.ip)
      .set('User-Agent', 'Vitest Browser')
      .set('Cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '))
      .set('X-CSRF-Token', this.cookies.get('csrf_token') ?? '');
    const res = await (body ? req.send(body) : req);
    this.keep(res);
    return res;
  }

  login(email: string, institution?: string, password = PASSWORD) {
    return this.send('post', '/api/v1/auth/login', { email, password, institution });
  }
}

const errorCode = (res: request.Response) => (res.body as { error?: { code: string } }).error?.code;

const collegeA = { id: '', slug: '' };
const collegeB = { id: '', slug: '' };
const platformUsers: string[] = [];
const started = new Date();

async function makeUser(
  institutionId: string | null,
  data: Partial<{
    status: 'ACTIVE' | 'SUSPENDED' | 'INVITED';
    passwordHash: string | null;
    email: string;
    totpEnabledAt: Date;
  }> = {},
) {
  const user = await unscopedPrisma.user.create({
    data: {
      institutionId,
      email: `${randomUUID()}@example.test`,
      name: 'Sample User',
      role: institutionId ? 'TNP_OFFICER' : 'SUPER_ADMIN',
      status: 'ACTIVE',
      passwordHash: await passwordService.hash(PASSWORD),
      ...data,
    },
  });
  if (!institutionId) platformUsers.push(user.id);
  return user;
}

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    college.id = await createTestTenant();
    college.slug = (
      await unscopedPrisma.institution.findUniqueOrThrow({ where: { id: college.id } })
    ).slug;
  }
});

afterAll(async () => {
  await dropTenants([collegeA.id, collegeB.id]);
  await unscopedPrisma.auditLog.deleteMany({
    where: {
      institutionId: null,
      createdAt: { gte: started },
      OR: [{ actorId: { in: platformUsers } }, { actorId: null }],
    },
  });
  await unscopedPrisma.user.deleteMany({ where: { id: { in: platformUsers } } });
  await redis.quit();
});

describe('auth endpoints', () => {
  it('login → me → refresh → logout', async () => {
    const user = await makeUser(collegeA.id);
    const browser = new Browser(app);

    const login = await browser.login(user.email, collegeA.slug);
    expect(login.status).toBe(200);
    expect(login.body).toEqual({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: 'TNP_OFFICER',
        institutionId: collegeA.id,
      },
    });
    expect(browser.cookies.has('access_token')).toBe(true);
    expect(browser.cookies.has('refresh_token')).toBe(true);

    const me = await browser.send('get', '/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect((me.body as { user: { id: string } }).user.id).toBe(user.id);

    const oldRefresh = browser.cookies.get('refresh_token');
    const refreshed = await browser.send('post', '/api/v1/auth/refresh');
    expect(refreshed.status).toBe(200);
    expect(browser.cookies.get('refresh_token')).not.toBe(oldRefresh);

    expect((await browser.send('post', '/api/v1/auth/logout')).status).toBe(204);
    expect(browser.cookies.has('access_token')).toBe(false);
    const after = await browser.send('post', '/api/v1/auth/refresh');
    expect(after.status).toBe(401);
  });

  it('replaying a rotated refresh cookie ends the session for everyone holding it', async () => {
    const user = await makeUser(collegeA.id);
    const browser = new Browser(app);
    await browser.login(user.email, collegeA.slug);
    const stolen = browser.cookies.get('refresh_token') ?? '';
    await browser.send('post', '/api/v1/auth/refresh');

    const thief = new Browser(app);
    thief.cookies.set('refresh_token', stolen);
    expect((await thief.send('post', '/api/v1/auth/refresh')).status).toBe(401);
    expect((await browser.send('post', '/api/v1/auth/refresh')).status).toBe(401);
  });

  it('answers every failed login with the same INVALID_CREDENTIALS body', async () => {
    const active = await makeUser(collegeA.id);
    const suspended = await makeUser(collegeA.id, { status: 'SUSPENDED' });
    const invited = await makeUser(collegeA.id, { status: 'INVITED', passwordHash: null });
    const attempts = [
      new Browser(app).login(active.email, collegeA.slug, 'wrong password here'),
      new Browser(app).login(`${randomUUID()}@example.test`, collegeA.slug),
      new Browser(app).login(active.email, 'no-such-college'),
      new Browser(app).login(suspended.email, collegeA.slug),
      new Browser(app).login(invited.email, collegeA.slug),
      new Browser(app).login(active.email),
    ];
    const bodies = (await Promise.all(attempts)).map((res) => [res.status, res.body as unknown]);
    for (const body of bodies) expect(body).toEqual(bodies[0]);
    expect(bodies[0]?.[0]).toBe(401);
    expect(errorCode((await attempts[0]) as request.Response)).toBe('INVALID_CREDENTIALS');
  });

  it('cannot sign in to another institution with the same email and password', async () => {
    const user = await makeUser(collegeA.id);
    const res = await new Browser(app).login(user.email, collegeB.slug);
    expect(res.status).toBe(401);
    expect(errorCode(res)).toBe('INVALID_CREDENTIALS');

    const twin = await makeUser(collegeB.id, {
      email: user.email,
      passwordHash: await passwordService.hash('another long password'),
    });
    const inB = await new Browser(app).login(user.email, collegeB.slug, 'another long password');
    expect((inB.body as { user: { id: string } }).user.id).toBe(twin.id);
  });

  it('rate limits after 5 attempts for the same IP and email', async () => {
    const user = await makeUser(collegeA.id);
    const browser = new Browser(app);
    for (let i = 0; i < 5; i += 1) {
      expect((await browser.login(user.email, collegeA.slug, 'wrong password here')).status).toBe(
        401,
      );
    }
    const blocked = await browser.login(user.email, collegeA.slug);
    expect(blocked.status).toBe(429);
    expect(errorCode(blocked)).toBe('RATE_LIMITED');
  });

  it('refuses a login without the CSRF header', async () => {
    const user = await makeUser(collegeA.id);
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD, institution: collegeA.slug });
    expect(res.status).toBe(403);
  });

  it('rejects unknown body keys', async () => {
    const res = await new Browser(app).send('post', '/api/v1/auth/login', {
      email: 'a@example.test',
      password: 'x',
      institutionId: collegeA.id,
    });
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });

  it('rehashes an outdated hash, records lastLoginAt and audits the outcome', async () => {
    const weak = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 4096 });
    const user = await makeUser(collegeA.id, { passwordHash: weak });
    await new Browser(app).login(user.email, collegeA.slug, 'wrong password here');
    await new Browser(app).login(user.email, collegeA.slug);

    const after = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(after.lastLoginAt).not.toBeNull();
    const actions = await unscopedPrisma.auditLog.findMany({
      where: { actorId: user.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(actions.map((a) => a.action)).toEqual(['auth.login_failed', 'auth.login_success']);
    expect(actions[1]).toMatchObject({
      institutionId: collegeA.id,
      ip: expect.any(String) as string,
    });
  });

  it('lists sessions, ends one, and refuses to end someone else’s', async () => {
    const user = await makeUser(collegeA.id);
    const laptop = new Browser(app);
    const phone = new Browser(app);
    await laptop.login(user.email, collegeA.slug);
    await phone.login(user.email, collegeA.slug);

    const list = await laptop.send('get', '/api/v1/auth/sessions');
    const sessions = (
      list.body as { data: Array<{ id: string; current: boolean; userAgent: string }> }
    ).data;
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);
    expect(sessions[0]?.userAgent).toBe('Vitest Browser');

    const phoneSession = sessions.find((s) => !s.current);
    const stranger = new Browser(app);
    await stranger.login((await makeUser(collegeA.id)).email, collegeA.slug);
    const strangerRes = await stranger.send('delete', `/api/v1/auth/sessions/${phoneSession?.id}`);
    expect(strangerRes.status).toBe(404);

    expect((await laptop.send('delete', `/api/v1/auth/sessions/${phoneSession?.id}`)).status).toBe(
      204,
    );
    expect((await phone.send('post', '/api/v1/auth/refresh')).status).toBe(401);
    expect((await laptop.send('post', '/api/v1/auth/refresh')).status).toBe(200);
  });

  it('logout-all ends every session and is audited', async () => {
    const user = await makeUser(collegeA.id);
    const one = new Browser(app);
    const two = new Browser(app);
    await one.login(user.email, collegeA.slug);
    await two.login(user.email, collegeA.slug);

    expect((await one.send('post', '/api/v1/auth/logout-all')).status).toBe(204);
    expect((await two.send('post', '/api/v1/auth/refresh')).status).toBe(401);
    expect(
      await unscopedPrisma.auditLog.count({
        where: { actorId: user.id, action: 'auth.logout_all' },
      }),
    ).toBe(1);
  });

  it('protects me, sessions and logout-all', async () => {
    const anon = new Browser(app);
    for (const [method, path] of [
      ['get', '/api/v1/auth/me'],
      ['get', '/api/v1/auth/sessions'],
      ['post', '/api/v1/auth/logout-all'],
    ] as const) {
      expect((await anon.send(method, path)).status).toBe(401);
    }
  });

  it('asks a 2FA user for the second factor without signing them in', async () => {
    const user = await makeUser(collegeA.id, { totpEnabledAt: new Date() });
    const browser = new Browser(app);
    const res = await browser.login(user.email, collegeA.slug);
    expect(res.body).toEqual({
      twoFactorRequired: true,
      challengeId: expect.any(String) as string,
    });
    expect(browser.cookies.has('access_token')).toBe(false);
    expect(browser.cookies.has('refresh_token')).toBe(false);
  });

  it('signs the platform admin in without an institution', async () => {
    const admin = await makeUser(null);
    const browser = new Browser(app);
    const res = await browser.login(admin.email);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ user: { role: 'SUPER_ADMIN', institutionId: null } });
    expect((await new Browser(app).login(admin.email, collegeA.slug)).status).toBe(401);
  });
});

describe('API docs', () => {
  it('serves Swagger UI listing the auth endpoints outside production', async () => {
    const page = await request(app).get('/api/docs/');
    expect(page.status).toBe(200);
    expect(page.text).toContain('swagger-ui');
    const init = await request(app).get('/api/docs/swagger-ui-init.js');
    for (const path of [
      '/auth/login',
      '/auth/refresh',
      '/auth/logout',
      '/auth/logout-all',
      '/auth/me',
      '/auth/sessions',
      '/auth/sessions/{id}',
    ]) {
      expect(init.text).toContain(`"${path}"`);
    }
  });
});
