import { expect, test, type Page } from '@playwright/test';

// The build's analytics host; PostHog is off entirely when no key was set at build time.
const host = new URL(process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com').host;
const analyticsBuilt = Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY);

/** Every request this page makes to the analytics host. */
function analyticsRequests(page: Page) {
  const seen: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).host === host) seen.push(req.url());
  });
  return seen;
}

const banner = (page: Page) => page.getByRole('region', { name: 'Cookies on this website' });

test('legal pages render their draft banner', async ({ page }) => {
  for (const doc of ['terms', 'privacy', 'dpa', 'cookies']) {
    await page.goto(`/legal/${doc}`);
    await expect(page.getByRole('note')).toContainText('to be reviewed by a lawyer');
  }
});

test('with consent rejected, nothing is sent to PostHog', async ({ page, context }) => {
  const seen = analyticsRequests(page);
  await page.goto('/');
  await banner(page).getByRole('button', { name: 'Reject' }).click();
  await expect(banner(page)).toBeHidden();

  const cookie = (await context.cookies()).find((c) => c.name === 'cookie_consent');
  expect(cookie?.value).toBe('denied');
  // Stored for about six months.
  expect((cookie?.expires ?? 0) - Date.now() / 1000).toBeGreaterThan(179 * 86_400);

  await page.goto('/pricing');
  await page.goto('/about');
  await page.waitForTimeout(1500);
  await expect(banner(page)).toBeHidden();
  expect(seen).toEqual([]);
});

test('the three choices carry equal weight, and Settings saves a choice', async ({ page }) => {
  await page.goto('/');
  const buttons = banner(page).getByRole('button');
  await expect(buttons).toHaveText(['Accept', 'Reject', 'Settings']);
  const classes = await buttons.evaluateAll((els: HTMLElement[]): string[] =>
    els.map((el) => el.className),
  );
  expect(new Set(classes).size).toBe(1);

  await banner(page).getByRole('button', { name: 'Settings' }).click();
  await expect(banner(page).getByRole('switch', { name: /Analytics/ })).not.toBeChecked();
  await banner(page).getByRole('button', { name: 'Save choices' }).click();
  await expect(banner(page)).toBeHidden();

  // The footer reopens the settings.
  await page.getByRole('button', { name: 'Cookie settings' }).click();
  await expect(banner(page).getByRole('button', { name: 'Save choices' })).toBeVisible();
});

test('with consent accepted, PostHog loads', async ({ page }) => {
  test.skip(!analyticsBuilt, 'built without NEXT_PUBLIC_POSTHOG_KEY');
  const seen = analyticsRequests(page);
  await page.goto('/');
  await banner(page).getByRole('button', { name: 'Accept' }).click();
  await expect.poll(() => seen.length, { timeout: 10_000 }).toBeGreaterThan(0);
});
