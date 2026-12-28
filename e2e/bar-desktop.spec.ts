import { test, expect } from './fixtures';

test.use({ viewport: { width: 1280, height: 800 } });

test('a 1280px la barra superior cabe en una fila', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.getByRole('button', { name: 'Screener' })).toBeVisible();
  await expect(page.locator('header.bar .status')).toBeVisible();
  const height = await page.locator('header.bar').evaluate((e) => e.getBoundingClientRect().height);
  expect(height).toBeLessThan(70);
});
