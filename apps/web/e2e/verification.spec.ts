import { expect, test } from '@playwright/test';

// Seeded by `pnpm db:seed`; local-only credentials.
const PASSWORD = 'Password@123456';
const STAFF = 'tnp-staff@demo-college.test';

test('a staff member verifies a student without the mouse', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(STAFF);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/tnp/, { timeout: 30_000 });

  await page.goto('/tnp/verification');
  const table = page.getByRole('table', { name: 'Profiles to verify' });
  // A real student row, not a loading placeholder.
  await expect(table.locator('tr[data-row-id]').first()).toBeVisible({ timeout: 30_000 });

  // ? shows the shortcuts.
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  // J opens the first student.
  await page.keyboard.press('j');
  const panel = page.getByRole('complementary').filter({ has: page.locator('#review-title') });
  const title = panel.locator('#review-title');
  await expect(title).toBeVisible({ timeout: 30_000 });
  const name = (await title.textContent()) ?? '';
  await expect(table.getByRole('row', { name: new RegExp(name) })).toHaveAttribute(
    'aria-current',
    'true',
  );

  // A approves the next pending document.
  await expect(panel.getByText('Next to review')).toBeVisible({ timeout: 30_000 });
  const pendingBefore = await panel.getByText(/Next to review|Waiting for review/).count();
  await page.keyboard.press('a');
  await expect(panel.getByText(/Next to review|Waiting for review/)).toHaveCount(pendingBefore - 1);

  // V verifies the profile and moves on to the next student.
  await page.keyboard.press('v');
  await expect(title).not.toHaveText(name, { timeout: 30_000 });
  await expect(table.getByRole('button', { name, exact: true })).toBeHidden();
});
