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

test('en móvil la columna del símbolo sigue visible al desplazar la tabla', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  const row = page.locator('.screener tbody tr', { hasText: 'ETHUSDT' });
  const cell = row.locator('td').first();
  await expect(cell).toBeVisible();
  const before = (await cell.boundingBox())!.x;
  const moved = await page.locator('.screener-scroll').evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    return el.scrollLeft;
  });
  expect(moved).toBeGreaterThan(0);
  expect((await cell.boundingBox())!.x).toBeCloseTo(before, 0);
  await row.hover();
  const bg = (el: Element) => getComputedStyle(el).backgroundColor;
  expect(await cell.evaluate(bg)).toBe(await row.evaluate(bg));
  expect(await cell.evaluate(bg)).not.toBe('rgba(0, 0, 0, 0)');
});
