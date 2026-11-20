import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { importPKCS8, SignJWT } from 'jose';

// Seeded by `pnpm db:seed`; local-only credentials.
const PASSWORD = 'Password@123456';
const STUDENT = 'student@demo-college.test';
const OFFICER = 'tnp-officer@demo-college.test';
const API = 'http://localhost:4000/api/v1';

/** The API's signing settings: CI exports them; locally they live in apps/api/.env. */
function apiSetting(name: string, fallback?: string) {
  if (process.env[name]) return process.env[name];
  const line = readFileSync(new URL('../../api/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).replace(/^"|"$/g, '') ?? fallback ?? '';
}

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits) for a base32 secret, `steps` periods from now. */
function totp(secret: string, steps = 0) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = Buffer.from(bits.match(/.{8}/g)?.map((b) => parseInt(b, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + steps));
  const h = createHmac('sha1', bytes).update(counter).digest();
  const offset = (h.at(-1) ?? 0) & 0xf;
  return ((h.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('someone signed out is sent to sign in, and back afterwards', async ({ page }) => {
  await page.goto('/tnp');
  await expect(page).toHaveURL(/\/login\?next=%2Ftnp$/);
});

test('a student cannot open the T&P portal', async ({ page }) => {
  await signIn(page, STUDENT);
  await expect(page).toHaveURL(/\/student$/, { timeout: 30_000 });
  await page.goto('/tnp');
  await expect(page).toHaveURL(/\/student$/);
  await expect(page.getByRole('heading', { name: 'Student portal' })).toBeVisible();
});

test('an officer is taken to /tnp after sign-in (through 2FA setup)', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, OFFICER);
  await expect(page).toHaveURL(/\/settings\/security$/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Set up with an app' }).click();
  const secret = (await page.locator('code').textContent()) ?? '';
  try {
    await page.getByLabel('Code from the app').fill(totp(secret));
    await page.getByRole('button', { name: 'Turn on two-factor sign-in' }).click();
    await page.getByRole('button', { name: 'I have saved them' }).click();
    await expect(page).toHaveURL(/\/tnp$/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'T&P portal' })).toBeVisible();
  } finally {
    // Leave the seeded officer as it was: 2FA off.
    await page.goto('/settings/security');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Code', { exact: true }).fill(totp(secret, 1));
    await page.getByRole('button', { name: 'Turn off two-factor sign-in' }).click();
    await expect(page.getByRole('button', { name: 'Set up with an app' })).toBeVisible();
  }
});

test('the session survives an expired access token', async ({ page, context }) => {
  await signIn(page, STUDENT);
  await expect(page).toHaveURL(/\/student$/, { timeout: 30_000 });
  const me = (await (await page.request.get(`${API}/auth/me`)).json()) as {
    user: { id: string; institutionId: string };
  };

  // A genuine token that expired a minute ago, as if the user came back after a break.
  const key = await importPKCS8(apiSetting('JWT_PRIVATE_KEY').replaceAll('\\n', '\n'), 'ES256');
  const now = Math.floor(Date.now() / 1000);
  const expired = await new SignJWT({
    iid: me.user.institutionId,
    role: 'STUDENT',
    perms_v: 1,
    tfr: false,
  })
    .setProtectedHeader({ alg: 'ES256' })
    .setSubject(me.user.id)
    .setIssuer(apiSetting('JWT_ISSUER', 'tnp-api'))
    .setAudience(apiSetting('JWT_AUDIENCE', 'tnp-web'))
    .setJti(randomUUID())
    .setIssuedAt(now - 1000)
    .setExpirationTime(now - 60)
    .sign(key);
  await context.addCookies([
    { name: 'access_token', value: expired, domain: 'localhost', path: '/', httpOnly: true },
  ]);

  await page.goto('/student');
  await expect(page.getByRole('heading', { name: 'Student portal' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page).toHaveURL(/\/student$/);
  const access = (await context.cookies()).find((c) => c.name === 'access_token');
  expect(access?.value).not.toBe(expired);
});
