import { expect, test, type Page } from '@playwright/test';

// Seeded by `pnpm db:seed`; local-only credentials.
const PASSWORD = 'Password@123456';
const STAFF = 'tnp-staff@demo-college.test';
// A CSE student of the batch of 2027.
const STUDENT = 'offer-student@demo-college.test';

// Its own client address, so these sign-ins do not count against the T&P account's sign-in limit
// (5 per 15 minutes per address and email) that the other specs share.
const OWN_ADDRESS = { 'x-forwarded-for': '198.51.100.77' };

async function signIn(page: Page, email: string, home: RegExp) {
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(home, { timeout: 30_000 });
}

test('T&P posts an announcement for one batch and the student sees it on their home page', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const title = `Orientation ${Date.now()}`;

  const tnp = await (await browser.newContext({ extraHTTPHeaders: OWN_ADDRESS })).newPage();
  await signIn(tnp, STAFF, /\/tnp$/);
  await tnp.goto('/tnp/announcements');
  await tnp.getByRole('button', { name: 'New announcement' }).first().click();
  const sheet = tnp.getByRole('dialog', { name: 'New announcement' });
  await sheet.getByLabel('Title').fill(title);
  await sheet.getByLabel('Message').fill('Be in the main hall at 10.');
  await sheet.getByLabel('CSE').check();
  await sheet.getByLabel('2027').check();
  await sheet.getByRole('button', { name: 'Post announcement' }).click();
  await expect(tnp.getByText(/Posted\. [\d,]+ students? (was|were) told/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(tnp.getByRole('heading', { name: title })).toBeVisible();

  const student = await (await browser.newContext({ extraHTTPHeaders: OWN_ADDRESS })).newPage();
  await signIn(student, STUDENT, /\/student/);
  await student.goto('/student');
  await expect(student.getByRole('heading', { name: 'Announcements', level: 2 })).toBeVisible();
  await expect(student.getByRole('heading', { name: title })).toBeVisible({ timeout: 30_000 });
  await student.goto('/student/announcements');
  await expect(student.getByRole('heading', { name: title })).toBeVisible();
});

test('T&P emails a drive’s company contact from a template', async ({ browser }) => {
  test.setTimeout(150_000);
  const page = await (await browser.newContext({ extraHTTPHeaders: OWN_ADDRESS })).newPage();
  await signIn(page, STAFF, /\/tnp$/);
  await page.goto('/tnp/drives');
  await page.getByRole('link', { name: 'Graduate Engineer Trainee' }).first().click();
  await page.getByRole('link', { name: 'Email company' }).click();
  await expect(page.getByRole('heading', { name: /^Email /, level: 1 })).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole('group', { name: 'To' }).getByRole('checkbox').first().check();
  await page.getByLabel('Start from a template').click();
  await page.getByRole('option', { name: 'Invite to recruit on campus' }).click();
  await expect(page.getByLabel('Subject')).toHaveValue(/Campus recruitment: \{driveTitle\}/);
  // The preview shows the fields filled in.
  await expect(page.getByRole('region', { name: 'Preview' })).toContainText(
    'Campus recruitment: Graduate Engineer Trainee',
  );
  await page.getByRole('button', { name: 'Send email' }).click();
  await expect(page.getByText(/Sending to 1 contact\./)).toBeVisible({ timeout: 30_000 });
});
