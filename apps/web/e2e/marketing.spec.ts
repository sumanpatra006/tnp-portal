import { expect, test } from '@playwright/test';

test('the home page carries its SEO metadata and structured data', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /^https?:\/\/[^/]+\/?$/,
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    /\/opengraph-image/,
  );
  const ld = await page.locator('script[type="application/ld+json"]').textContent();
  const types = (JSON.parse(ld ?? '{}') as { '@graph': { '@type': string }[] })['@graph'].map(
    (node) => node['@type'],
  );
  expect(types).toEqual(['Organization', 'SoftwareApplication']);
});

test('the mobile menu opens and lists the site pages', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu.getByRole('link', { name: 'Pricing' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Start free trial' })).toBeVisible();
});

test('the Open Graph image, sitemap and robots.txt are served', async ({ request }) => {
  const image = await request.get('/opengraph-image');
  expect(image.headers()['content-type']).toBe('image/png');

  expect(await (await request.get('/sitemap.xml')).text()).toContain('<loc>');

  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /tnp');
  expect(robots).toContain('Sitemap: ');
});
