import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import {
  requiresTwoFactor,
  type BillingJobPayload,
  type DeliveryEvent,
  type EmailJob,
  type DriveJobPayload,
  type ExportJobPayload,
  type ResumeJobPayload,
  type FileJobPayload,
  type ImportJobPayload,
} from '@tnp/shared';
import type { Express } from 'express';
import { generate, generateSecret } from 'otplib';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import type { RedisReply } from 'rate-limit-redis';
import request from 'supertest';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../app.js';
import { createCache } from '../config/cache.js';
import type { Mail } from '../config/mailer.js';
import { createNotificationHub } from '../config/notificationHub.js';
import { passwordService } from '../modules/auth/password.service.js';
import { encrypt } from '../utils/crypto.js';
import { apiRoutes } from '../routes.js';

/** Integration-test helpers: the real app on the test database and Redis, with mail captured. */

export const PASSWORD = 'correct horse battery staple';
export const WEB_ORIGIN = 'http://localhost:3000';
/** The only Turnstile token the test app accepts. */
export const TURNSTILE_PASS = 'turnstile-pass';
export const SALES_EMAIL = 'sales@example.test';
export const RAZORPAY_WEBHOOK_SECRET = 'test-webhook-secret-0123456789';
/** Svix-style: "whsec_" and a base64 key. */
export const RESEND_WEBHOOK_SECRET = `whsec_${Buffer.from('resend-test-signing-key-0123456').toString('base64')}`;
/** The app under test encrypts TOTP secrets with this key, so tests can seed 2FA users. */
const TOTP_KEY = randomBytes(32);
/** Raw TOTP secrets of users made with `twoFactor: true`, by user id. */
const totpSecrets = new Map<string, string>();

/** The full app, with outgoing mail kept in `mails` instead of sent. */
export function createTestApp() {
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  afterAll(() => redis.quit());
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const mails: Mail[] = [];
  const logger = pino({ level: 'silent' });
  /** Stored objects by key, instead of S3. */
  const files = new Map<string, Buffer>();
  /** Jobs added to the import queue; a repeated job id is ignored, as BullMQ does. */
  const queued: { name: string; payload: ImportJobPayload; jobId: string }[] = [];
  const exportJobs: { name: string; payload: ExportJobPayload; jobId: string }[] = [];
  const billingJobs: { name: string; payload: BillingJobPayload; jobId: string }[] = [];
  const fileJobs: { name: string; payload: FileJobPayload; jobId: string }[] = [];
  const emailJobs: { name: string; payload: EmailJob | DeliveryEvent; jobId: string }[] = [];
  const resumeJobs: { name: string; payload: ResumeJobPayload; jobId: string }[] = [];
  const driveJobs: { name: string; payload: DriveJobPayload; jobId: string; delayMs: number }[] =
    [];
  /** Razorpay subscriptions created by checkout, instead of calling Razorpay. */
  const razorpaySubscriptions: { planId: string; notes: Record<string, string> }[] = [];

  const notificationHub = createNotificationHub(
    process.env.REDIS_URL ?? 'redis://localhost:6379',
    logger,
  );
  afterAll(() => notificationHub.close());

  const app = createApp({
    logger,
    webOrigin: WEB_ORIGIN,
    isProduction: false,
    healthChecks: { postgres: () => Promise.resolve(), redis: () => Promise.resolve() },
    ...apiRoutes({
      isProduction: false,
      sendCommand: (command, ...args) => redis.call(command, ...args) as Promise<RedisReply>,
      cache: createCache(redis),
      mailer: {
        send: (mail) => {
          mails.push(mail);
          return Promise.resolve();
        },
      },
      turnstile: { verify: (token) => Promise.resolve(token === TURNSTILE_PASS) },
      salesNotifyEmail: SALES_EMAIL,
      storage: {
        put: (key, body) => {
          files.set(key, body);
          return Promise.resolve();
        },
        downloadUrl: (key) => Promise.resolve(`https://storage.test/${key}?signed`),
        viewUrl: (key) => Promise.resolve(`https://storage.test/${key}?view`),
        uploadUrl: (key) => Promise.resolve(`https://storage.test/${key}?put`),
      },
      importQueue: {
        add: (name, payload, jobId) => {
          if (!queued.some((j) => j.jobId === jobId)) queued.push({ name, payload, jobId });
          return Promise.resolve();
        },
      },
      exportQueue: {
        add: (name, payload, jobId) => {
          if (!exportJobs.some((j) => j.jobId === jobId)) exportJobs.push({ name, payload, jobId });
          return Promise.resolve();
        },
      },
      billingQueue: {
        add: (name, payload, jobId) => {
          if (!billingJobs.some((j) => j.jobId === jobId))
            billingJobs.push({ name, payload, jobId });
          return Promise.resolve();
        },
      },
      fileQueue: {
        add: (name, payload, jobId) => {
          if (!fileJobs.some((j) => j.jobId === jobId)) fileJobs.push({ name, payload, jobId });
          return Promise.resolve();
        },
      },
      resumeQueue: {
        add: (name, payload, jobId) => {
          if (!resumeJobs.some((j) => j.jobId === jobId)) resumeJobs.push({ name, payload, jobId });
          return Promise.resolve();
        },
      },
      driveQueue: {
        add: (name, payload, jobId, delayMs) => {
          if (!driveJobs.some((j) => j.jobId === jobId))
            driveJobs.push({ name, payload, jobId, delayMs });
          return Promise.resolve();
        },
      },
      emailQueue: {
        add: (name, payload, jobId) => {
          if (!emailJobs.some((j) => j.jobId === jobId)) emailJobs.push({ name, payload, jobId });
          return Promise.resolve();
        },
      },
      resendWebhookSecret: RESEND_WEBHOOK_SECRET,
      notificationHub,
      streamHeartbeatMs: 100,
      razorpay: {
        webhookSecret: RAZORPAY_WEBHOOK_SECRET,
        createSubscription: (planId, notes) => {
          razorpaySubscriptions.push({ planId, notes });
          const id = `sub_test${razorpaySubscriptions.length}${Date.now()}`;
          return Promise.resolve({ id, shortUrl: `https://rzp.io/i/${id}` });
        },
      },
      webOrigin: WEB_ORIGIN,
      totpEncryptionKey: TOTP_KEY,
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

  return {
    app,
    mails,
    mailTo,
    files,
    queued,
    exportJobs,
    billingJobs,
    fileJobs,
    driveJobs,
    emailJobs,
    resumeJobs,
    razorpaySubscriptions,
  };
}

/** The link in a queued email, or '' when it has none. */
export const urlIn = (mail: Mail | undefined) => (mail && 'url' in mail.data ? mail.data.url : '');

/** The token from the link in a mail (`?token=…` or an `/invite/…` path). */
export const tokenIn = (mail: Mail | undefined) =>
  /(?:[?&]token=|\/invite\/)([\w-]+)/.exec(urlIn(mail))?.[1];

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

  async send(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
    headers: Record<string, string> = {},
  ) {
    if (method !== 'get' && !this.cookies.has('csrf_token')) {
      await this.send('get', '/api/v1/auth/csrf');
    }
    const agent = request(this.target);
    const req = agent[method](path)
      .set('X-Forwarded-For', this.ip)
      .set('User-Agent', 'Vitest Browser')
      .set('Cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '))
      .set('X-CSRF-Token', this.cookies.get('csrf_token') ?? '')
      .set(headers);
    const res = await (body ? req.send(body) : req);
    this.keep(res);
    return res;
  }

  /** A multipart POST with one file, as a browser form upload sends it. */
  async upload(path: string, file: { field?: string; body: Buffer; name: string; type: string }) {
    if (!this.cookies.has('csrf_token')) await this.send('get', '/api/v1/auth/csrf');
    const res = await request(this.target)
      .post(path)
      .set('X-Forwarded-For', this.ip)
      .set('Cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '))
      .set('X-CSRF-Token', this.cookies.get('csrf_token') ?? '')
      .attach(file.field ?? 'file', file.body, { filename: file.name, contentType: file.type });
    this.keep(res);
    return res;
  }

  login(email: string, institution?: string, password = PASSWORD) {
    return this.send('post', '/api/v1/auth/login', { email, password, institution });
  }

  /** Full sign-in: the password step, then the authenticator code if the user has 2FA. */
  async signIn(user: { id: string; email: string }, institution?: string) {
    const res = await this.login(user.email, institution);
    const { challengeId } = res.body as { challengeId?: string };
    if (!challengeId) return res;
    // Each code works once; forget the last used step so a test can sign in twice in 30 s.
    await unscopedPrisma.user.update({ where: { id: user.id }, data: { totpLastStep: null } });
    const code = await generate({ secret: totpSecrets.get(user.id) ?? '' });
    return this.send('post', '/api/v1/auth/2fa/challenge', { challengeId, code });
  }
}

type UserOverrides = Partial<{
  role: 'STUDENT' | 'TNP_STAFF' | 'TNP_OFFICER' | 'COLLEGE_ADMIN' | 'RECRUITER' | 'SUPER_ADMIN';
  status: 'ACTIVE' | 'SUSPENDED' | 'INVITED';
  passwordHash: string | null;
  email: string;
  /** Defaults to verified for roles that need 2FA, which cannot sign in without it. */
  emailVerifiedAt: Date | null;
  /** Turns on 2FA with a known secret, so `Browser.signIn` can answer the challenge. */
  twoFactor: boolean;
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

  async function makeUser(institutionId: string | null, overrides: UserOverrides = {}) {
    const { twoFactor = false, ...data } = overrides;
    const secret = twoFactor ? generateSecret() : undefined;
    // A role that needs no 2FA, unless a test asks for one.
    const role = data.role ?? (institutionId ? 'TNP_STAFF' : 'SUPER_ADMIN');
    const user = await unscopedPrisma.user.create({
      data: {
        institutionId,
        email: `${randomUUID()}@example.test`,
        name: 'Sample User',
        role,
        status: 'ACTIVE',
        emailVerifiedAt: requiresTwoFactor(role) ? new Date() : null,
        passwordHash: await passwordService.hash(PASSWORD),
        ...(secret ? { totpSecret: encrypt(TOTP_KEY, secret), totpEnabledAt: new Date() } : {}),
        ...data,
      },
    });
    if (secret) totpSecrets.set(user.id, secret);
    if (!institutionId) platformUsers.push(user.id);
    return user;
  }

  return { collegeA, collegeB, makeUser };
}
