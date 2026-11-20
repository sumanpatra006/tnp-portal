import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';
import { NextRequest } from 'next/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { middleware } from './middleware';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });

beforeAll(() => {
  // As in CI: one line, with literal \n escapes.
  process.env.JWT_PUBLIC_KEY = publicKey
    .export({ type: 'spki', format: 'pem' })
    .toString()
    .trim()
    .replaceAll('\n', '\\n');
  process.env.JWT_ISSUER = 'tnp-api';
  process.env.JWT_AUDIENCE = 'tnp-web';
});

async function token(claims: Record<string, unknown>, { expiresIn = 900, key = privateKey } = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ iid: 'inst_1', perms_v: 1, tfr: false, ...claims })
    .setProtectedHeader({ alg: 'ES256' })
    .setSubject('user_1')
    .setIssuer('tnp-api')
    .setAudience('tnp-web')
    .setJti(randomUUID())
    .setIssuedAt(now - 1000)
    .setExpirationTime(now + expiresIn)
    .sign(await importPKCS8(key.export({ type: 'pkcs8', format: 'pem' }).toString(), 'ES256'));
}

async function visit(path: string, accessToken?: string) {
  const req = new NextRequest(new URL(path, 'http://localhost:3000'), {
    headers: accessToken ? { cookie: `access_token=${accessToken}` } : {},
  });
  const res = await middleware(req);
  return res.headers.get('location')?.replace('http://localhost:3000', '') ?? 'next';
}

describe('middleware', () => {
  it('sends a signed-out visitor to sign in, remembering where they were going', async () => {
    expect(await visit('/tnp/drives?x=1')).toBe('/login?next=%2Ftnp%2Fdrives%3Fx%3D1');
  });

  it('lets a role into its own portal and sends it home from others', async () => {
    const student = await token({ role: 'STUDENT' });
    expect(await visit('/student/drives', student)).toBe('next');
    expect(await visit('/tnp', student)).toBe('/student');
    expect(await visit('/tnp', await token({ role: 'COLLEGE_ADMIN' }))).toBe('next');
    expect(await visit('/tnp', await token({ role: 'SUPER_ADMIN' }))).toBe('/platform');
  });

  it('sends a user who must set up 2FA to security settings', async () => {
    expect(await visit('/tnp', await token({ role: 'TNP_OFFICER', tfr: true }))).toBe(
      '/settings/security',
    );
  });

  it('lets a genuine expired token through for a refresh, still checking its role', async () => {
    expect(await visit('/student', await token({ role: 'STUDENT' }, { expiresIn: -60 }))).toBe(
      'next',
    );
    expect(await visit('/tnp', await token({ role: 'STUDENT' }, { expiresIn: -60 }))).toBe(
      '/student',
    );
  });

  it('treats forged or foreign tokens as signed out', async () => {
    const foreign = await token({ role: 'SUPER_ADMIN' }, { key: other.privateKey });
    expect(await visit('/platform', foreign)).toBe('/login?next=%2Fplatform');
    const [header, , sig] = (await token({ role: 'STUDENT' })).split('.');
    const body = Buffer.from(JSON.stringify({ role: 'SUPER_ADMIN' })).toString('base64url');
    expect(await visit('/platform', `${header}.${body}.${sig}`)).toBe('/login?next=%2Fplatform');
    expect(await visit('/student', await token({ role: 'ROOT' }))).toBe('/login?next=%2Fstudent');
  });
});
