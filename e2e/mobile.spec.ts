import { test, expect } from './fixtures';

test.use({ viewport: { width: 390, height: 844 } });

test('en móvil el gráfico ocupa el ancho y no hay desplazamiento horizontal', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  const chart = await page.locator('.chart').boundingBox();
  expect(chart!.width).toBeGreaterThan(380);
  expect(chart!.height).toBeGreaterThanOrEqual(360);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
