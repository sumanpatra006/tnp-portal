import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext } from '@playwright/test';
import { importPKCS8, SignJWT } from 'jose';

// Seeded by `pnpm db:seed`; local-only credentials.
const PASSWORD = 'Password@123456';
const STAFF = 'tnp-staff@demo-college.test';
const API = 'http://localhost:4000/api/v1';
// Seeded drive: rounds in progress, one selected applicant.
const DRIVE = 'Graduate Trainee';

/** The API's signing settings: CI exports them; locally they live in apps/api/.env. */
function apiSetting(name: string, fallback?: string) {
  if (process.env[name]) return process.env[name];
  const line = readFileSync(new URL('../../api/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).replace(/^"|"$/g, '') ?? fallback ?? '';
}

/**
 * An access cookie for the signed-in user with the officer's role. Share links need
 * `sharelink:manage`, which only an officer has, and an officer has to pass two-factor sign-in;
 * minting the token keeps this test about the share link rather than about signing in.
 */
async function becomeOfficer(context: BrowserContext, user: { id: string; institutionId: string }) {
  const key = await importPKCS8(apiSetting('JWT_PRIVATE_KEY').replaceAll('\\n', '\n'), 'ES256');
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    iid: user.institutionId,
    role: 'TNP_OFFICER',
    perms_v: 1,
    tfr: false,
  })
    .setProtectedHeader({ alg: 'ES256' })
    .setSubject(user.id)
    .setIssuer(apiSetting('JWT_ISSUER', 'tnp-api'))
    .setAudience(apiSetting('JWT_AUDIENCE', 'tnp-web'))
    .setJti(randomUUID())
    .setIssuedAt(now)
    .setExpirationTime(now + 900)
    .sign(key);
  await context.addCookies([
    { name: 'access_token', value: token, domain: 'localhost', path: '/', httpOnly: true },
  ]);
}

test('a share link shows a drive’s progress with names hidden, until it is revoked', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  // Its own client address, so this sign-in does not count against the T&P account's sign-in
  // limit (5 per 15 minutes per address and email) that the other specs share.
  const context = await browser.newContext({
    extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.78' },
  });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(STAFF);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/tnp/, { timeout: 30_000 });

  const me = (await (await page.request.get(`${API}/auth/me`)).json()) as {
    user: { id: string; institutionId: string };
  };
  await becomeOfficer(context, me.user);

  const drives = (await (await page.request.get(`${API}/drives?limit=100`)).json()) as {
    data: { id: string; title: string }[];
  };
  const driveId = drives.data.find((d) => d.title === DRIVE)?.id ?? '';
  expect(driveId).not.toBe('');

  const { csrfToken } = (await (await page.request.get(`${API}/auth/csrf`)).json()) as {
    csrfToken: string;
  };
  const headers = { 'x-csrf-token': csrfToken };
  const created = await page.request.post(`${API}/drives/${driveId}/share-links`, {
    headers,
    data: { expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
  });
  expect(created.status()).toBe(201);
  const link = (await created.json()) as { token: string; shareLink: { id: string } };

  // The applicant's name and registration number, which the link must not show.
  const applicants = (await (
    await page.request.get(`${API}/drives/${driveId}/applications?limit=50`)
  ).json()) as { data: { student: { name: string; regNo: string } }[] };
  const student = applicants.data[0]?.student;
  expect(student?.name).toBeTruthy();

  await page.goto(`/share/${link.token}`);
  await expect(page.getByRole('heading', { name: DRIVE, level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex.*nofollow/);
  await expect(page.getByText('Student names and registration numbers are hidden')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Interview' })).toBeVisible();
  const body = (await page.locator('body').textContent()) ?? '';
  expect(body).not.toContain(student?.name ?? 'missing');
  expect(body).not.toContain(student?.regNo ?? 'missing');

  await page.request.post(`${API}/drives/${driveId}/share-links/${link.shareLink.id}/revoke`, {
    headers,
  });
  await page.goto(`/share/${link.token}`);
  await expect(page.getByText('This link is no longer available')).toBeVisible({
    timeout: 30_000,
  });
});
