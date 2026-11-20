import { createHmac, generateKeyPairSync } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '../../utils/AppError.js';
import { createAuthRepository, type AuthRepository } from './auth.repository.js';
import { clearAuthCookies, setAuthCookies } from './cookies.js';
import {
  createTokenService,
  hashToken,
  REFRESH_ABSOLUTE_MS,
  REFRESH_SLIDING_MS,
  type TokenConfig,
} from './token.service.js';

const pair = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
};
const config: TokenConfig = { ...pair(), issuer: 'tnp-api', audience: 'tnp-web' };
const claims = { sub: 'user_1', iid: 'inst_1', role: 'TNP_OFFICER', permsV: 3 } as const;

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const payload = () => {
  const iat = Math.floor(Date.now() / 1000);
  return { ...claims, perms_v: 3, jti: 'j', iss: 'tnp-api', aud: 'tnp-web', iat, exp: iat + 900 };
};

const unauthenticated = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('UNAUTHENTICATED');
    return;
  }
  throw new Error('expected UNAUTHENTICATED');
};

describe('access tokens', () => {
  const tokens = createTokenService(config, {} as AuthRepository);

  it('signs ES256 tokens for 15 minutes that verify back to the same claims', () => {
    const token = tokens.signAccess(claims);
    expect(jwt.decode(token, { complete: true })?.header.alg).toBe('ES256');
    const decoded = jwt.decode(token) as { iat: number; exp: number; jti: string };
    expect(decoded.exp - decoded.iat).toBe(900);
    expect(decoded.jti).toBeTruthy();
    expect(tokens.verifyAccess(token)).toMatchObject(claims);
  });

  it('gives every token a different jti', () => {
    expect(tokens.verifyAccess(tokens.signAccess(claims)).jti).not.toBe(
      tokens.verifyAccess(tokens.signAccess(claims)).jti,
    );
  });

  it('rejects an HS256 token signed with the public key', () => {
    const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload())}`;
    const sig = createHmac('sha256', config.publicKey).update(body).digest('base64url');
    unauthenticated(() => tokens.verifyAccess(`${body}.${sig}`));
  });

  it('rejects an unsigned alg:none token', () => {
    unauthenticated(() =>
      tokens.verifyAccess(`${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload())}.`),
    );
  });

  it('rejects a token whose payload was changed', () => {
    const [header, , sig] = tokens.signAccess(claims).split('.');
    const forged = `${header}.${b64({ ...payload(), role: 'SUPER_ADMIN', iid: null })}.${sig}`;
    unauthenticated(() => tokens.verifyAccess(forged));
  });

  it('rejects a token signed by another key', () => {
    const other = createTokenService({ ...config, ...pair() }, {} as AuthRepository);
    unauthenticated(() => tokens.verifyAccess(other.signAccess(claims)));
  });

  it.each([
    ['issuer', { issuer: 'someone-else' }],
    ['audience', { audience: 'someone-else' }],
  ])('rejects a token from another %s', (_, override) => {
    const other = createTokenService({ ...config, ...override }, {} as AuthRepository);
    unauthenticated(() => tokens.verifyAccess(other.signAccess(claims)));
  });

  it('rejects an expired token', () => {
    const iat = Math.floor(Date.now() / 1000) - 3600;
    const expired = jwt.sign({ ...payload(), iat, exp: iat + 900 }, config.privateKey, {
      algorithm: 'ES256',
    });
    unauthenticated(() => tokens.verifyAccess(expired));
  });

  it('rejects a correctly signed token without our claims', () => {
    const bare = jwt.sign({ sub: 'user_1' }, config.privateKey, {
      algorithm: 'ES256',
      issuer: config.issuer,
      audience: config.audience,
      expiresIn: 900,
    });
    unauthenticated(() => tokens.verifyAccess(bare));
  });
});

describe('refresh tokens (database)', () => {
  const repo = createAuthRepository(unscopedPrisma);
  let tenant = '';
  let userId = '';

  beforeAll(async () => {
    tenant = await createTestTenant();
    ({ id: userId } = await unscopedPrisma.user.create({
      data: { institutionId: tenant, email: 'token@example.test', name: 'Sample', role: 'STUDENT' },
    }));
  });
  afterAll(() => dropTenants([tenant]));

  const rows = (familyId: string) =>
    unscopedPrisma.refreshToken.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } });
  const familyOf = async (raw: string) =>
    (await unscopedPrisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashToken(raw) } }))
      .familyId;

  it('stores only a SHA-256 hash of a 256-bit token', async () => {
    const { token } = await createTokenService(config, repo).issueRefresh(userId);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    const stored = await unscopedPrisma.refreshToken.findMany({ where: { userId } });
    expect(stored.some((r) => r.tokenHash === hashToken(token))).toBe(true);
    expect(stored.some((r) => r.tokenHash === token)).toBe(false);
  });

  it('rotates: the old token is revoked and the new one is in the same family', async () => {
    const tokens = createTokenService(config, repo);
    const first = await tokens.issueRefresh(userId);
    const second = await tokens.rotate(first.token);
    expect(second.userId).toBe(userId);
    const family = await rows(await familyOf(first.token));
    expect(family).toHaveLength(2);
    expect(family[0]?.revokedAt).not.toBeNull();
    expect(family[1]?.revokedAt).toBeNull();
    expect(family[1]?.tokenHash).toBe(hashToken(second.token));
  });

  it('reusing a rotated token revokes the whole family and audits it', async () => {
    const tokens = createTokenService(config, repo);
    const first = await tokens.issueRefresh(userId);
    const second = await tokens.rotate(first.token);
    const familyId = await familyOf(first.token);

    await expect(tokens.rotate(first.token, { ip: '203.0.113.7' })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect((await rows(familyId)).every((r) => r.revokedAt)).toBe(true);
    await expect(tokens.rotate(second.token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    const audit = await unscopedPrisma.auditLog.findMany({
      where: { entityId: familyId, action: 'auth.refresh_reuse' },
    });
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({ actorId: userId, institutionId: tenant });
    expect(audit.some((a) => a.ip === '203.0.113.7')).toBe(true);
  });

  it('only one of two concurrent rotations of the same token wins', async () => {
    const tokens = createTokenService(config, repo);
    const { token } = await tokens.issueRefresh(userId);
    const results = await Promise.allSettled([tokens.rotate(token), tokens.rotate(token)]);
    expect(results.filter((r) => r.status === 'fulfilled').length).toBeLessThanOrEqual(1);
    expect((await rows(await familyOf(token))).every((r) => r.revokedAt)).toBe(true);
  });

  it('rejects unknown and expired tokens without touching anything else', async () => {
    const start = new Date();
    let clock = start;
    const tokens = createTokenService(config, repo, () => clock);
    await expect(tokens.rotate('not-a-token')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    const { token, expiresAt } = await tokens.issueRefresh(userId);
    expect(expiresAt.getTime() - start.getTime()).toBe(REFRESH_SLIDING_MS);
    clock = new Date(start.getTime() + REFRESH_SLIDING_MS + 1);
    await expect(tokens.rotate(token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect((await rows(await familyOf(token)))[0]?.revokedAt).toBeNull();
  });

  it('slides 7 days per rotation but never past 30 days from the first login', async () => {
    const start = new Date();
    let clock = start;
    const tokens = createTokenService(config, repo, () => clock);
    let { token } = await tokens.issueRefresh(userId);
    for (const day of [6, 12, 18, 24]) {
      clock = new Date(start.getTime() + day * 86_400_000);
      ({ token } = await tokens.rotate(token));
    }
    clock = new Date(start.getTime() + 29 * 86_400_000);
    const last = await tokens.rotate(token);
    expect(last.expiresAt.getTime()).toBe(start.getTime() + REFRESH_ABSOLUTE_MS);
  });

  it('revoke and revokeAll end sessions', async () => {
    const tokens = createTokenService(config, repo);
    const a = await tokens.issueRefresh(userId);
    const b = await tokens.issueRefresh(userId);
    await tokens.revoke(a.token);
    await expect(tokens.rotate(a.token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await tokens.revokeAll(userId);
    expect(await unscopedPrisma.refreshToken.count({ where: { userId, revokedAt: null } })).toBe(0);
    await expect(tokens.rotate(b.token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});

describe('auth cookies', () => {
  const app = (isProduction: boolean) =>
    express()
      .get('/set', (_req, res) => {
        setAuthCookies(
          res,
          { access: 'a', refresh: 'r', refreshExpiresAt: new Date(Date.now() + 60_000) },
          isProduction,
        );
        res.end();
      })
      .get('/clear', (_req, res) => {
        clearAuthCookies(res, isProduction);
        res.end();
      });

  const cookie = (res: request.Response, name: string) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${name}=`));

  it('sets httpOnly SameSite=Lax cookies, with the refresh token limited to the auth path', async () => {
    const res = await request(app(true)).get('/set');
    expect(cookie(res, 'access_token')).toMatch(/Path=\/;.*HttpOnly; Secure; SameSite=Lax/);
    // The cookie lasts as long as the session; the JWT inside expires after 15 minutes.
    expect(cookie(res, 'access_token')).toMatch(/Expires=/);
    expect(cookie(res, 'refresh_token')).toMatch(
      /Path=\/api\/v1\/auth;.*HttpOnly; Secure; SameSite=Lax/,
    );
  });

  it('drops Secure on the access cookie outside production only', async () => {
    const res = await request(app(false)).get('/set');
    expect(cookie(res, 'access_token')).not.toContain('Secure');
    expect(cookie(res, 'refresh_token')).toContain('Secure');
  });

  it('clears both cookies on their own paths', async () => {
    const res = await request(app(true)).get('/clear');
    expect(cookie(res, 'access_token')).toMatch(
      /access_token=;.*Path=\/;.*Expires=Thu, 01 Jan 1970/,
    );
    expect(cookie(res, 'refresh_token')).toMatch(/Path=\/api\/v1\/auth;.*Expires=Thu, 01 Jan 1970/);
  });
});
