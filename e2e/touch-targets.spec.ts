import { test, expect } from './fixtures';

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

test('en táctil los controles miden al menos 40px y la watchlist se ve', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.getByRole('complementary', { name: 'Lista de seguimiento' })).toBeVisible();
  const low = await page.locator('.app button, .app select, .app .menu summary').evaluateAll((els) =>
    els.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 39.5).map((e) => e.outerHTML.slice(0, 80)),
  );
  expect(low).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
