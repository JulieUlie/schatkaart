// The welcome window, the scan screen, search and the card sheet fit the most used phones, tablets and
// desktop screens (see formats.ts). TCGdex is faked (tests/support/tcgdex.ts).
import { test, expect } from '@playwright/test';
import { mockTcgdex } from '../support/tcgdex';
import { FORMATS, expectFits, watchErrors } from './formats';

for (const f of FORMATS) {
  test.describe(f.name, () => {
    test.use(f.use);

    test('welcome, scan screen, search and card sheet fit the screen', async ({ page }) => {
      const errors = watchErrors(page);
      await mockTcgdex(page);
      await page.goto('/');
      const welcome = page.getByRole('dialog', { name: 'Profile' });
      await expect(welcome.getByRole('heading', { name: "Hi! I'm Schatje." })).toBeVisible();
      await expectFits(page, f.touch, 'welcome');
      await welcome.getByRole('textbox', { name: 'Name' }).fill('Tester');
      await welcome.getByRole('button', { name: "Let's go!" }).click();
      await expect(page.getByRole('heading', { name: 'Ready to hunt for treasure?' })).toBeVisible();
      await expectFits(page, f.touch, 'scan screen');

      await page.locator('.controls').getByRole('button', { name: 'Search by name' }).click();
      const search = page.getByRole('dialog', { name: 'Find a card' });
      await search.getByRole('searchbox').fill('Charizard');
      const hit = search.locator('#searchResults button').filter({ hasText: 'Charizard' }).filter({ hasText: 'Base Set · 4/102' });
      await expect(hit).toBeVisible();
      await expectFits(page, f.touch, 'search');

      await hit.click();
      const sheet = page.getByRole('dialog', { name: 'Card' });
      await expect(sheet.getByRole('heading', { name: 'Is this your card?' })).toBeVisible();
      await expectFits(page, f.touch, 'card sheet');
      expect(errors).toEqual([]);
    });
  });
}
