import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockTcgdex } from '../support/tcgdex';

// The page around the scanner: head tags, icons, the 404 page, headings, the skip link and accessibility
// with axe's best-practice rules, on a laptop and a phone, light and dark.
const RULES = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];

const violations = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(RULES).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`);

/** First visit: answer the welcome window. */
async function enter(page: Page) {
  await mockTcgdex(page);
  await page.goto('/');
  await page.getByRole('button', { name: "Let's go!" }).click();
  await expect(page.getByRole('dialog', { name: 'Profile' })).toBeHidden();
}

test('head tags for search, sharing and the home screen', async ({ page, request }) => {
  await mockTcgdex(page);
  await page.goto('/');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://schatkaart.julietous.workers.dev/');
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /Schatkaart/);
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href', 'apple-touch-icon.png'); // iOS ignores SVG

  const { icons } = await (await request.get('/manifest.webmanifest')).json();
  const png = icons.filter((i: { type: string }) => i.type === 'image/png');
  expect(png.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const { src, sizes } of [...png, { src: 'apple-touch-icon.png', sizes: '180x180' }]) {
    const res = await request.get('/' + src);
    expect(res.headers()['content-type']).toBe('image/png');
    const body = await res.body();
    expect(`${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`, src).toBe(sizes);
  }
});

test('an unknown address answers 404 with the way back; the API keeps its own answers', async ({ page, request }) => {
  await mockTcgdex(page);
  const res = await page.goto('/no-such-page');
  expect(res!.status()).toBe(404);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No treasure at this address');
  await page.getByRole('link', { name: 'Back to Schatkaart' }).click();
  await expect(page.getByRole('heading', { name: "Hi! I'm Schatje." })).toBeVisible();

  const api = await request.get('/api/no-such-route', { headers: { 'Sec-Fetch-Mode': 'navigate' } });
  expect(api.status()).toBe(404);
  expect(await api.json()).toEqual({ error: 'not_found' });
});

test('pages carry the basic security headers', async ({ request }) => {
  for (const path of ['/', '/no-such-page', '/js/app.js']) {
    const headers = (await request.get(path)).headers();
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test('every screen has one main heading and no axe violations, best practice included @mobile', async ({ page }) => {
      await mockTcgdex(page);
      await page.goto('/');
      await expect(page.getByRole('dialog', { name: 'Profile' })).toBeVisible();
      expect(await violations(page), 'welcome').toEqual([]);
      await page.getByRole('button', { name: "Let's go!" }).click();
      for (const [hash, title] of [['scan', 'Ready to hunt for treasure?'], ['collection', "Collector's collection"], ['settings', 'Settings']]) {
        await page.goto('/#' + hash);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
        expect(await violations(page), hash).toEqual([]);
      }
      await page.goto('/no-such-page');
      expect(await violations(page), '404').toEqual([]);
    });
  });
}

test('the skip link jumps past the menu and keeps the screen you are on', async ({ page }) => {
  await enter(page);
  await page.goto('/#settings');
  await page.reload();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(/#settings$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
});

test('settings link to more apps, above the tab bar and easy to tap @mobile', async ({ page }) => {
  await enter(page);
  await page.goto('/#settings');
  const link = page.getByRole('link', { name: 'More apps' });
  await expect(link).toHaveAttribute('href', 'https://apps.julietous.workers.dev/');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const box = (await link.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(24);
  const onTop = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent, [box.x + box.width / 2, box.y + box.height / 2]);
  expect(onTop).toBe('More apps');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the page says what it needs', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.no-js')).toBeVisible();
    await expect(page.locator('.no-js')).toContainText('Schatkaart needs JavaScript');
  });
});
