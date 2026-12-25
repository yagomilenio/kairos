import { expect, test } from './fixtures';

test('el menú de indicadores se cierra con Escape y con un clic fuera', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  const menu = page.locator('details.menu', { hasText: 'Indicadores' });
  await menu.locator('summary').click();
  await menu.getByRole('checkbox').first().focus();
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open', '');
  await menu.locator('summary').click();
  await page.locator('.chart').first().click();
  await expect(menu).not.toHaveAttribute('open', '');
});

test('Escape cierra Ajustes', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings')).toBeHidden();
});

test('a 360 px las temporalidades caben en una fila sin desbordar la página', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  expect((await page.locator('.bar .intervals').boundingBox())!.height).toBeLessThan(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
