import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { Express } from 'express';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import type { RedisReply } from 'rate-limit-redis';
import request from 'supertest';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../app.js';
import type { Mail } from '../config/mailer.js';
import { passwordService } from '../modules/auth/password.service.js';
import { apiRoutes } from '../routes.js';

/** Integration-test helpers: the real app on the test database and Redis, with mail captured. */

export const PASSWORD = 'correct horse battery staple';
export const WEB_ORIGIN = 'http://localhost:3000';

/** The full app, with outgoing mail kept in `mails` instead of sent. */
export function createTestApp() {
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  afterAll(() => redis.quit());
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const mails: Mail[] = [];
  const logger = pino({ level: 'silent' });

  const app = createApp({
    logger,
    webOrigin: WEB_ORIGIN,
    isProduction: false,
    healthChecks: { postgres: () => Promise.resolve(), redis: () => Promise.resolve() },
    api: apiRoutes({
      isProduction: false,
      sendCommand: (command, ...args) => redis.call(command, ...args) as Promise<RedisReply>,
      mailer: {
        send: (mail) => {
          mails.push(mail);
          return Promise.resolve();
        },
      },
      webOrigin: WEB_ORIGIN,
      logger,
      jwt: {
        privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
        issuer: 'tnp-api',
        audience: 'tnp-web',
      },
    }),
  });

  /** Waits for mail sent in the background to `to`; undefined if none arrives. */
  const mailTo = async (to: string, timeoutMs = 2000) => {
    for (let waited = 0; waited <= timeoutMs; waited += 25) {
      const mail = mails.findLast((m) => m.to === to);
      if (mail) return mail;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return undefined;
  };

  return { app, mails, mailTo };
}

/** The token from the link in a mail body. */
export const tokenIn = (mail: Mail | undefined) => /[?&]token=([\w-]+)/.exec(mail?.text ?? '')?.[1];

export const errorCode = (res: request.Response) =>
  (res.body as { error?: { code: string } }).error?.code;

/** A browser stand-in: keeps cookies (Secure ones too) and sends the CSRF header. */
export class Browser {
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

  async send(method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object) {
    if (method !== 'get' && !this.cookies.has('csrf_token')) {
      await this.send('get', '/api/v1/auth/csrf');
    }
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

type UserOverrides = Partial<{
  role: 'STUDENT' | 'TNP_STAFF' | 'TNP_OFFICER' | 'COLLEGE_ADMIN' | 'RECRUITER' | 'SUPER_ADMIN';
  status: 'ACTIVE' | 'SUSPENDED' | 'INVITED';
  passwordHash: string | null;
  email: string;
  totpEnabledAt: Date;
  emailVerifiedAt: Date;
}>;

/** Two throwaway colleges for the file, and a factory for users in them (or the platform). */
export function useColleges() {
  const collegeA = { id: '', slug: '' };
  const collegeB = { id: '', slug: '' };
  const platformUsers: string[] = [];
  const started = new Date();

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
  });

  async function makeUser(institutionId: string | null, data: UserOverrides = {}) {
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

  return { collegeA, collegeB, makeUser };
}
