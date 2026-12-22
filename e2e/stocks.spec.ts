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

test('el mercado español carga el screener de TradingView sin pedir clave', async ({ page }) => {
  await page.route('https://www.tradingview-widget.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>screener</p>' }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Acciones', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Acciones' });
  await panel.getByRole('button', { name: 'España' }).click();
  await expect(panel.locator('iframe[title="Screener de España"]')).toHaveAttribute('src', /spain/);
  await expect(panel.getByLabel('Clave de Finnhub')).toHaveCount(0);
});

test('una acción en el gráfico pide la clave, deja corregirla y carga', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('AAPL');
  await search.press('Enter');
  await expect(search).toHaveValue('US:AAPL');

  const key = page.getByLabel('Clave de Twelve Data');
  await key.fill('mala');
  await key.press('Enter');
  await expect(page.locator('.error').filter({ hasText: 'no válida' })).not.toHaveCount(0);

  await key.fill('buena');
  await key.press('Enter');
  await expect(key).toHaveCount(0);
  await expect(page.locator('.error')).toHaveCount(0);
  // En acciones los datos se consultan periódicamente y no se muestra etiqueta de estado.
  await expect(page.locator('.status')).toHaveCount(0);
});

test('sin clave sale el aviso inicial y se puede posponer', async ({ page }) => {
  await page.goto('/');
  const notice = page.getByRole('dialog', { name: 'Configurar acciones' });
  await expect(notice).toContainText('API keys');
  await notice.getByRole('button', { name: 'Ahora no' }).click();
  await expect(notice).toHaveCount(0);
});
