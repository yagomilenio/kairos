import { expect, test } from './fixtures';

test('el editor busca, reordena, persiste y restaura las columnas', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  await page.getByRole('button', { name: 'Screener' }).click();
  const headers = page.locator('.screener th');
  await expect(headers.nth(1)).toHaveText(/^Cierre \S+$/);
  const picker = page.locator('.col-picker summary');
  await picker.click();
  const menu = (await page.locator('.col-menu').boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.getByRole('button', { name: /^Bajar Cierre / }).click();
  await expect(headers.nth(1)).toHaveText('RSI 14');
  await page.getByLabel('Buscar columna').fill('adx');
  await page.getByRole('checkbox', { name: 'ADX 14' }).check();
  await expect(headers.last()).toHaveText('ADX 14');
  await page.reload();
  await page.getByRole('button', { name: 'Screener' }).click();
  await expect(headers.nth(1)).toHaveText('RSI 14');
  await picker.click();
  await page.getByRole('button', { name: 'Restaurar predeterminadas' }).click();
  await expect(headers.nth(1)).toHaveText(/^Cierre \S+$/);
  await expect(headers).toHaveCount(8);
});
