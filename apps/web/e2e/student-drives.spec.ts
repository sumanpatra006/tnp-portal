import { expect, test } from '@playwright/test';

// Seeded by `pnpm db:seed`; local-only credentials. This student's profile is not verified.
const PASSWORD = 'Password@123456';
const STUDENT = 'student@demo-college.test';

test('a student sees open drives and why they cannot apply yet', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(STUDENT);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/student/, { timeout: 30_000 });

  await page.goto('/student/drives');
  const card = page.getByRole('listitem').filter({ hasText: 'Graduate Engineer Trainee' });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText(/^(Eligible|Not eligible)$/)).toBeVisible();
  await expect(card.getByText(/Closes in/)).toBeVisible();
  await expect(card.getByText('₹ 12 LPA')).toBeVisible();

  await card.getByRole('link', { name: 'Graduate Engineer Trainee' }).click();
  await expect(page.getByRole('heading', { name: 'Can you apply?' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Apply' })).toBeDisabled();
  await expect(page.getByText('Only verified profiles can apply.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= 390)).toBe(true);
});
