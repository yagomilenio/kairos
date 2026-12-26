import { expect, test } from './fixtures';

test('a 360 px la lista del buscador cabe en la pantalla', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/#/graficas');
  await page.locator('.status').waitFor();
  await page.getByRole('combobox').first().click();
  const list = page.getByRole('listbox', { name: 'Resultados' });
  await expect(list).toBeVisible();
  const box = (await list.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  const logo = (await page.locator('.brand').first().boundingBox())!;
  expect(logo.x).toBeGreaterThanOrEqual(0);
});
