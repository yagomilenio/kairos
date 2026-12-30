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
