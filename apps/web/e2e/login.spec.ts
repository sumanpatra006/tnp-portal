import { expect, test } from '@playwright/test';

// Seeded by `pnpm db:seed`; local-only credentials.
const STAFF = { email: 'tnp-staff@demo-college.test', password: 'Password@123456' };

test('a T&P staff member signs in and lands on the T&P portal', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(STAFF.email);
  await page.getByLabel('Password', { exact: true }).fill(STAFF.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // The first visit compiles /tnp in dev, so allow for it.
  await expect(page).toHaveURL(/\/tnp$/, { timeout: 30_000 });
});

test('a wrong password shows a plain message and stays on the form', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  // A new address each run, so repeated local runs never meet the sign-in rate limit.
  await page.getByLabel('Email').fill(`nobody-${Date.now()}@demo-college.test`);
  await page.getByLabel('Password', { exact: true }).fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Next.js adds its own empty role="alert" route announcer, so match ours by text.
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'The email, password or college code is not correct.' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
