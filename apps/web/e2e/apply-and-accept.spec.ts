import { expect, test } from '@playwright/test';

// Seeded by `pnpm db:seed`: a verified student already selected in "Graduate Trainee" at Sample
// Motors with an offer to answer, and eligible for the open "Graduate Engineer Trainee" drive.
// The seed puts this student back to that state each time it runs.
const PASSWORD = 'Password@123456';
const STUDENT = 'offer-student@demo-college.test';

test('a student applies, then accepts an offer, on a 360 px phone', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(STUDENT);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/student/, { timeout: 30_000 });

  // Apply.
  await page.goto('/student/drives');
  await page.getByRole('link', { name: 'Graduate Engineer Trainee' }).click();
  await expect(page.getByText('You meet every rule for this drive.')).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: /Apply to Graduate Engineer Trainee/ });
  await expect(sheet.getByText('Role: Software Engineer')).toBeVisible();
  await sheet.getByRole('button', { name: 'Submit application' }).click();
  await expect(sheet.getByText(/You applied for Software Engineer/)).toBeVisible({
    timeout: 30_000,
  });
  await sheet.getByRole('link', { name: 'See your applications' }).click();

  // Both applications, with the seeded results.
  await expect(page.getByRole('heading', { name: 'Applications', level: 1 })).toBeVisible();
  const applied = page.getByRole('listitem').filter({ hasText: 'Graduate Engineer Trainee' });
  const selected = page
    .getByRole('listitem')
    .filter({ hasText: 'Sample Motors Ltd · Graduate Trainee' });
  await expect(applied.getByText('Applied', { exact: true })).toBeVisible();
  await expect(selected.getByText('Selected', { exact: true })).toBeVisible();

  // Accept the offer: the policy withdraws the application just made.
  await selected.getByRole('link', { name: 'See the offer' }).click();
  await expect(page.getByText(/Accepting withdraws 1 other application/)).toBeVisible({
    timeout: 30_000,
  });
  const bell = page.getByRole('button', { name: /^Notifications/ });
  const bellBefore = await bell.getAttribute('aria-label');
  await page.getByRole('button', { name: 'Accept offer' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Accept offer' }).click();
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible({ timeout: 30_000 });

  // The policy withdrew the other application: the outbox, the worker and the live stream put it
  // in the bell within seconds, without a reload.
  await expect(bell).not.toHaveAttribute('aria-label', bellBefore ?? '', { timeout: 5_000 });
  await bell.click();
  await expect(page.getByText('Application withdrawn').first()).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/student/applications');
  await expect(selected.getByText('Placed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(applied.getByText('Withdrawn', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= 360)).toBe(true);
});
