import { expect, test } from '@playwright/test';

// Seeded by `pnpm db:seed`; local-only credentials.
const PASSWORD = 'Password@123456';
const RECRUITER = 'recruiter@demo-college.test';
// The seeded drive this company user was given: rounds in progress, one selected applicant.
const DRIVE = 'Graduate Trainee';

test('a company user works their own drive and sends offer paperwork to T&P', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  // Its own client address, so this sign-in does not count against the limit the other specs
  // share (5 per 15 minutes per address and email).
  const context = await browser.newContext({
    extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.79' },
  });
  const page = await context.newPage();

  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(RECRUITER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/recruiter$/, { timeout: 30_000 });

  // The portal shows the one drive the college shared, and nothing else.
  await expect(page.getByRole('heading', { name: 'Your drives', level: 1 })).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: DRIVE });
  await expect(card).toHaveCount(1);
  await card.getByRole('link', { name: DRIVE }).click();
  await expect(page.getByRole('heading', { name: DRIVE, level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  // The subtitle names the college, the location and where the drive stands.
  await expect(page.getByText(/Demo College of Engineering · Chennai/)).toBeVisible();

  // Its applicants, with the round tabs the college set up.
  const table = page.getByRole('table');
  await expect(table.locator('tr[data-row-id]').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Interview/ })).toBeVisible();

  // The offer paperwork: nothing in it is required, and T&P releases it. A run that already
  // sent it (the seed keeps submissions) finds the row waiting on T&P instead of the button.
  const send = page.getByRole('button', { name: /^Send offer/ }).first();
  if (await send.isVisible()) {
    await send.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: /^Offer for / })).toBeVisible();
    await sheet.getByRole('button', { name: 'Send to T&P' }).click();
    await expect(
      page.getByText('Sent to the T&P cell. They release it to the student.'),
    ).toBeVisible({ timeout: 30_000 });
  }
  await expect(table.getByText('With T&P').first()).toBeVisible({ timeout: 30_000 });

  // A drive the college did not share is not theirs to open, whatever the URL says.
  const other = (await (
    await page.request.get('http://localhost:4000/api/v1/recruiter/drives')
  ).json()) as { data: { id: string }[] };
  expect(other.data).toHaveLength(1);
  await page.goto('/recruiter/drives/clnotadriveofyours0000001');
  await expect(page.getByText('This drive is not shared with you')).toBeVisible({
    timeout: 30_000,
  });
});
