import { expect, test } from '@playwright/test';

test('con clave, un ISIN se busca y se carga con la atribución de Sparcero', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kairos:sparcero:key', 'propia'));
  await page.route('**/relay/sparcero/**', (route) => {
    expect(route.request().url()).not.toContain('propia');
    expect(route.request().headers()['x-api-key']).toBe('propia');
    return route.fulfill({ json: { series: [{ candles: [[1798416000, 190, 195, 189, 193, 1000], [1798502400, 193, 196, 192, 194, 1200]] }] } });
  });
  await page.goto('/#/graficas');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('DE0007164600');
  await page.getByRole('option', { name: /DE0007164600/ }).click();
  await expect(search).toHaveValue('DE0007164600.XETR');
  await expect(page.getByText('Data by Sparcero')).toBeVisible();
});

test('en Favoritos a 360 px, el ISIN se ve entero junto a un precio retrasado', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos:sparcero:key', 'propia');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['XETR:DE0007164600'] }));
  });
  await page.route('**/relay/sparcero/**', (route) =>
    route.fulfill({ json: { DE0007164600: { XETR: { EUR: { p: 195.44, t: 1798618489, pcp: 193.16 } } } } }),
  );
  await page.goto('/#/graficas');

  await expect(page.locator('.favorites li')).toContainText('195,44');
  const name = page.locator('.favorites li strong');
  await expect(name).toHaveText('DE0007164600.XETR');
  expect(await name.evaluate((e) => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth)).toBe(true);
});
