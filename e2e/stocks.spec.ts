import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Page } from '@playwright/test';
import { apiReply, expect, test } from './fixtures';

async function openStocks(page: Page) {
  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  await page.getByRole('tab', { name: 'Acciones' }).click();
  return page.getByRole('tabpanel', { name: 'Acciones' });
}

test('el mercado español carga el screener de TradingView sin pedir token', async ({ page }) => {
  await page.route('https://www.tradingview-widget.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>screener</p>' }),
  );
  await page.goto('/#/graficas');
  const panel = await openStocks(page);
  await expect(panel.locator('iframe[title="Screener de acciones"]')).toHaveAttribute('src', /spain/);
  await expect(panel.getByRole('textbox')).toHaveCount(0);
});

test('una acción en el gráfico pide el token, deja corregirlo y carga', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('AAPL');
  await search.press('Enter');
  await expect(search).toHaveValue('US:AAPL');

  const key = page.getByLabel('Token de la API');
  await key.fill('mala');
  await key.press('Enter');
  await expect(page.locator('.error').filter({ hasText: 'no es válido' })).not.toHaveCount(0);

  await key.fill('buena');
  await key.press('Enter');
  await expect(key).toHaveCount(0);
  await expect(page.locator('.error')).toHaveCount(0);
  // En acciones los datos se consultan periódicamente y no se muestra etiqueta de estado.
  await expect(page.locator('.status')).toHaveCount(0);
});

test('sin token no sale ningún aviso y la cuenta está en ajustes', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.getByRole('button', { name: 'Screener' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Configurar acciones' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  const settings = page.getByRole('region', { name: 'Ajustes' });
  await expect(settings.getByRole('heading', { name: 'Cuenta de Google' })).toBeVisible();
  await expect(settings.getByLabel('Token de la API')).toBeVisible();
  await settings.getByRole('button', { name: 'Cerrar' }).click();
  await expect(settings).toHaveCount(0);
});

test('Screener reúne cripto y acciones en pestañas y conserva lo cargado al cambiar', async ({ page }) => {
  await page.route('https://www.tradingview-widget.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>screener</p>' }),
  );
  await page.goto('/#/graficas');
  await expect(page.getByRole('button', { name: 'Acciones', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Screener', exact: true }).click();

  const crypto = page.getByRole('tab', { name: 'Cripto' });
  const stocks = page.getByRole('tab', { name: 'Acciones' });
  await expect(crypto).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Cripto' }).locator('tbody tr')).toHaveCount(4);

  await crypto.focus();
  await page.keyboard.press('ArrowRight');
  await expect(stocks).toBeFocused();
  await expect(stocks).toHaveAttribute('aria-selected', 'true');
  const panel = page.getByRole('tabpanel', { name: 'Acciones' });
  await expect(page.getByRole('tabpanel', { name: 'Cripto' })).toBeHidden();

  await crypto.click();
  await expect(panel).toBeHidden();
  await stocks.click();

  await page.getByRole('button', { name: '← Gráficas' }).click();
  await expect(page.getByRole('main', { name: 'Screener' })).toHaveCount(0);
});

test('una acción se puede ver en euros, sin dibujar ni crear alertas', async ({ page, mock: _mock }) => {
  // Cambio fijo de 1,25 dólares por euro. Esta ruta tiene prioridad sobre la del mock general.
  await page.route(
    (url) => url.pathname.endsWith('/api/v3/klines') && url.searchParams.get('symbol') === 'EURUSDT',
    (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: ['2025-11-30', '2025-12-01', '2025-12-02', '2025-12-03'].map((d) => [Date.parse(`${d}T00:00:00Z`), '1.25', '1.25', '1.25', '1.25', '1']),
      }),
  );
  await page.addInitScript(() => localStorage.setItem('kairos:api:token', 'buena'));
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('AAPL');
  await search.press('Enter');

  await page.getByLabel('Moneda de la acción').selectOption('EUR');
  await expect(page.getByLabel('Precio de la alerta')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tendencia' })).toBeDisabled();
  await expect(page.locator('.loader')).toHaveCount(0);

  await page.locator('summary', { hasText: 'Exportar' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV', exact: true }).click()]);
  const lines = (await readFile(await dl.path(), 'utf8')).trimEnd().split('\n');
  expect(dl.suggestedFilename()).toContain('EUR');
  expect(lines.at(-1)?.split(',').slice(1, 5)).toEqual(['80', '88', '72', '84']);

  await page.getByLabel('Moneda de la acción').selectOption('USD');
  await expect(page.getByLabel('Precio de la alerta')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tendencia' })).toBeEnabled();
});

test('FFH se busca y carga como acción de Toronto', async ({ page, mock: _mock }) => {
  const urls: URL[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/v1/candles')) urls.push(new URL(r.url()));
  });
  await page.addInitScript(() => localStorage.setItem('kairos:api:token', 'buena'));
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('FFH');
  await expect(page.getByRole('option', { name: /Fairfax/ })).toHaveCount(1);
  await search.press('Enter');
  await expect(search).toHaveValue('CA:FFH');
  await expect.poll(() => urls.length).toBeGreaterThan(0);
  expect(urls[0].searchParams.get('symbol')).toBe('CA:FFH');
  expect(urls[0].searchParams.get('provider')).toBe('eodhd');
  // Sin conversión EUR/USD: el precio de Toronto va en dólares canadienses.
  await expect(page.getByLabel('Moneda de la acción')).toHaveCount(0);
});

test('un fallo de la API se muestra en la gráfica', async ({ page, mock: _mock }) => {
  await page.route('**/v1/candles*', (route) => apiReply(route, { code: 'not_found', message: 'Símbolo no encontrado' }, 404));
  await page.addInitScript(() => localStorage.setItem('kairos:api:token', 'buena'));
  await openFairfax(page);
  await expect(page.locator('.error').filter({ hasText: 'Símbolo no encontrado' })).not.toHaveCount(0);
});

async function openFairfax(page: Page) {
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('FFH');
  await expect(page.getByRole('option', { name: /Fairfax/ })).toHaveCount(1);
  await search.press('Enter');
  await expect(search).toHaveValue('CA:FFH');
}

test('al volver de 1y a 1d el gráfico se vuelve a encuadrar', async ({ page, mock: _mock }, info) => {
  const daily = Array.from({ length: 40 }, (_, i) => ({ time: Date.UTC(2025, 10, 1 + i), open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 1000 }));
  await page.route('**/v1/candles*', (route) => apiReply(route, daily));
  await page.addInitScript(() => localStorage.setItem('kairos:api:token', 'buena'));
  await openFairfax(page);
  const chart = page.locator('.tv-lightweight-charts').first();
  const shot = async () => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    return chart.screenshot();
  };
  const day = page.getByRole('button', { name: '1d', exact: true });
  const year = page.getByRole('button', { name: '1y', exact: true });
  // la primera vuelta deja las dos temporalidades en caché, que es cuando fallaba
  const before = await shot();
  await year.click();
  await shot();
  await day.click();
  await shot();
  await year.click();
  await shot();
  await day.click();
  // la vista de referencia se guarda en esta misma ejecución; se toleran diferencias de suavizado
  await mkdir(dirname(info.snapshotPath('antes.png')), { recursive: true });
  await writeFile(info.snapshotPath('antes.png'), before);
  expect(await shot()).toMatchSnapshot('antes.png', { maxDiffPixelRatio: 0.01 });
});
