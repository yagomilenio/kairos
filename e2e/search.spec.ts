import { test, expect } from './fixtures';

test('busca por nombre y cambia de símbolo con el teclado', async ({ page, mock }) => {
  await page.goto('/#/graficas');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  // Las gráficas se cargan aparte: el atajo no existe hasta que están montadas.
  await expect(search).toBeVisible();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('ethereum');
  await expect(page.getByRole('option').first()).toContainText('ETH');
  await search.press('Enter');
  await expect(search).toHaveValue('ETHUSDT');
  await expect.poll(() => mock.requests.some((u) => u.searchParams.get('symbol') === 'ETHUSDT')).toBe(true);
});

test('elige un resultado con el ratón', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.click();
  await page.getByRole('option', { name: /SOL/ }).click();
  await expect(search).toHaveValue('SOLUSDT');
  await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('Intro sin resultados no cambia el símbolo ni cierra la lista', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.click();
  await expect(page.getByRole('option').first()).toBeVisible();
  await search.fill('zzzzzzzz');
  await search.press('Enter');
  await expect(page.getByRole('listbox')).toContainText('Sin resultados');
  await search.press('Escape');
  await expect(search).toHaveValue('BTCUSDT');
});
