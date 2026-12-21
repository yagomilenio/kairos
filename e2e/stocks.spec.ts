import { expect, test } from './fixtures';

test('el analizador de acciones pide la clave y muestra la tabla', async ({ page }) => {
  await page.route('https://finnhub.io/**', (route) => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith('/quote')
      ? { c: 100, dp: 1.5 }
      : url.pathname.endsWith('/profile2')
        ? { name: `Empresa ${url.searchParams.get('symbol')}`, marketCapitalization: 1000 }
        : url.pathname.endsWith('/metric')
          ? { metric: { peTTM: 20, epsTTM: 5 } }
          : [];
    return route.fulfill({ json: body });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Acciones', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Acciones' });
  await panel.getByLabel('Clave de Finnhub').fill('clave-de-prueba');
  await panel.getByRole('button', { name: 'Guardar y cargar' }).click();
  await expect(panel.locator('tbody tr')).toHaveCount(10);
  await expect(panel.getByRole('cell', { name: 'Empresa AAPL' })).toBeVisible();
});
