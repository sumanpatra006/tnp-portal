import { expect, test, type Page } from '@playwright/test';

// Seeded by `pnpm db:seed`; local-only credentials.
const PASSWORD = 'Password@123456';
const STAFF = 'tnp-staff@demo-college.test';

/** `datetime-local` value `hours` from now, in the browser's time zone. */
const localIn = (hours: number) => {
  const d = new Date(Date.now() + hours * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('T&P creates and publishes a drive', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/login');
  await page.getByLabel('College code').fill('demo-college');
  await page.getByLabel('Email').fill(STAFF);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/tnp/, { timeout: 30_000 });

  await page.goto('/tnp/drives');
  await page.getByRole('link', { name: 'New drive' }).click();
  await expect(page.getByRole('heading', { name: 'New drive' })).toBeVisible({ timeout: 30_000 });

  // 1. Basics: nothing is saved until the basics are in.
  const title = `E2E Analyst ${Date.now()}`;
  await page.getByRole('button', { name: 'Save draft and continue' }).click();
  await expect(page.getByText('Choose a company.')).toBeVisible();
  await choose(page, 'Company', 'Sample Analytics Pvt Ltd');
  await page.getByLabel('Drive title').fill(title);
  await page.getByLabel('Job description').fill('Analyse data and build dashboards.');
  await page.getByRole('button', { name: 'Save draft and continue' }).click();
  await expect(page).toHaveURL(/\/tnp\/drives\/\w+\/edit\?step=1/, { timeout: 30_000 });

  // 2. Roles: CTC typed in lakhs, shown with Indian grouping.
  await page.getByLabel('Role title').fill('Data Analyst');
  await page.getByLabel('CTC (LPA)').fill('12.4');
  await expect(page.getByText('₹ 12.4 LPA (₹ 12,40,000 a year)')).toBeVisible();
  await expect(page.getByText('Draft saved')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Next: Eligibility' }).click();

  // 3. Eligibility, with the live count.
  await page.getByLabel('Minimum CGPA').fill('7');
  await page.getByLabel('Minimum 10th %').fill('60');
  await expect(page.getByText(/verified students are eligible/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Draft saved')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Next: Schedule' }).click();

  // 4. Schedule and rounds.
  await page.getByLabel('Opens').fill(localIn(1));
  await page.getByLabel('Closes').fill(localIn(72));
  await page.getByRole('button', { name: 'Add a round' }).click();
  await page.getByLabel('Name').fill('Online test');
  await expect(page.getByText('Draft saved')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Next: Review & publish' }).click();

  // 5. Review and publish.
  await expect(page.getByText('CGPA 7.00 or more')).toBeVisible();
  await expect(page.getByText('Before you can publish')).toBeHidden();
  await page.getByRole('button', { name: 'Publish drive' }).click();
  await expect(page).toHaveURL(/\/tnp\/drives\/\w+$/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(page.getByText('Published', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: '₹ 12.4 LPA' })).toBeVisible();

  // Registration can be opened ahead of schedule, after a confirmation.
  await page.getByRole('button', { name: 'Open registration now' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Open registration now' })
    .click();
  await expect(page.getByText('Registration open', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Registration opened', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'All drives' }).click();
  await expect(page.getByRole('row', { name: new RegExp(title) })).toContainText(
    'Registration open',
  );
});
