import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

async function openStocks(page: Page) {
  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  await page.getByRole('tab', { name: 'Acciones' }).click();
  return page.getByRole('tabpanel', { name: 'Acciones' });
}

test('el mercado español carga el screener de TradingView sin pedir clave', async ({ page }) => {
  await page.route('https://www.tradingview-widget.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>screener</p>' }),
  );
  await page.goto('/#/graficas');
  const panel = await openStocks(page);
  await expect(panel.locator('iframe[title="Screener de acciones"]')).toHaveAttribute('src', /spain/);
  await expect(panel.getByRole('textbox')).toHaveCount(0);
});

test('una acción en el gráfico pide la clave, deja corregirla y carga', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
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

test('sin clave no sale ningún aviso y la cuenta está en ajustes', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.getByRole('button', { name: 'Screener' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Configurar acciones' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  const settings = page.getByRole('region', { name: 'Ajustes' });
  await expect(settings.getByRole('heading', { name: 'Cuenta de Google' })).toBeVisible();
  await expect(settings.getByLabel('Clave de Twelve Data')).toBeVisible();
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

const series = {
  values: [3, 2, 1].map((d) => ({ datetime: `2025-12-0${d}`, open: '100', high: '110', low: '90', close: '105', volume: '1000' })),
};

async function openLimitedStock(page: Page, answer: (call: number) => object) {
  const calls = { n: 0 };
  await page.route('https://api.twelvedata.com/time_series*', (route) => {
    // La paginación del histórico (end_date) no cuenta: aquí se miden las consultas de velas recientes.
    const older = new URL(route.request().url()).searchParams.has('end_date');
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: older ? series : answer(++calls.n) });
  });
  await page.clock.install({ time: new Date('2026-12-22T10:00:00Z') });
  await page.addInitScript(() => localStorage.setItem('kairos:twelvedata:key', 'buena'));
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('AAPL');
  await search.press('Enter');
  await expect(page.locator('.status')).toHaveCount(0);
  await expect.poll(() => calls.n).toBe(1);
  return calls;
}

test('el límite por minuto solo pone la rueda en la gráfica sin velas, avisa si tarda y reintenta', async ({ page }) => {
  const calls = await openLimitedStock(page, (n) =>
    n === 2 ? { status: 'error', code: 429, message: 'You have run out of API credits for the current minute.' } : series,
  );
  await page.getByRole('button', { name: '+ Gráfica' }).click();
  const loader = page.locator('.loader');
  await expect.poll(() => calls.n).toBe(2);
  await expect(loader).toHaveCount(1);
  await expect(page.locator('.pane').nth(1).locator('.spinner')).toBeVisible();
  await expect(page.getByText('Demasiadas consultas')).toHaveCount(0);
  await page.clock.runFor(16_000);
  await expect(loader).toHaveText('Ten paciencia, está tardando más de lo normal.');
  await page.clock.runFor(60_000);
  await expect(loader).toHaveCount(0);
});

test('el límite diario avisa y no reintenta', async ({ page }) => {
  const calls = await openLimitedStock(page, (n) =>
    n === 1 ? series : { status: 'error', code: 429, message: 'You have run out of API credits for the day.' },
  );
  await page.clock.runFor(60_000);
  await expect(page.locator('.limit')).toHaveText('Has alcanzado el límite de hoy. Vuelve a intentarlo mañana');
  await page.clock.runFor(300_000);
  await expect(page.locator('.status')).toHaveText('sin conexión');
  await expect(page.locator('.error')).toHaveCount(1);
  expect(calls.n).toBe(2);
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
  await page.addInitScript(() => localStorage.setItem('kairos:twelvedata:key', 'buena'));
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
  const seriesUrls: URL[] = [];
  await page.route('https://api.twelvedata.com/time_series*', (route) => {
    seriesUrls.push(new URL(route.request().url()));
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: series });
  });
  await page.addInitScript(() => localStorage.setItem('kairos:twelvedata:key', 'buena'));
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('FFH');
  await expect(page.getByRole('option', { name: /Fairfax/ })).toHaveCount(1);
  await search.press('Enter');
  await expect(search).toHaveValue('CA:FFH');
  await expect.poll(() => seriesUrls.length).toBeGreaterThan(0);
  expect(seriesUrls[0].searchParams.get('symbol')).toBe('FFH');
  expect(seriesUrls[0].searchParams.get('country')).toBe('Canada');
  expect(seriesUrls[0].searchParams.get('exchange')).toBe('TSX');
  // Sin conversión EUR/USD: el precio de Toronto va en dólares canadienses.
  await expect(page.getByLabel('Moneda de la acción')).toHaveCount(0);
});

test('FFH con clave gratuita explica el plan de Toronto y ofrece FRFHF', async ({ page, mock: _mock }) => {
  await page.route('https://api.twelvedata.com/time_series*', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 'error', code: 403, message: 'Symbol not available with your plan' },
    }),
  );
  await page.addInitScript(() => localStorage.setItem('kairos:twelvedata:key', 'buena'));
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('FFH');
  await expect(page.getByRole('option', { name: /Fairfax/ })).toHaveCount(1);
  await search.press('Enter');
  await expect(page.getByText('Los valores de Toronto (TSX) necesitan un plan de pago')).toBeVisible();
  await page.getByRole('button', { name: 'Abrir FRFHF' }).click();
  await expect(search).toHaveValue('US:FRFHF');
});

test('un fallo de Toronto que no es de plan no habla de planes', async ({ page, mock: _mock }) => {
  await page.route('https://api.twelvedata.com/time_series*', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 'error', code: 500, message: 'Internal server error' },
    }),
  );
  await page.addInitScript(() => localStorage.setItem('kairos:twelvedata:key', 'buena'));
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('FFH');
  await expect(page.getByRole('option', { name: /Fairfax/ })).toHaveCount(1);
  await search.press('Enter');
  await expect(page.locator('.error').filter({ hasText: 'Internal server error' })).not.toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abrir FRFHF' })).toHaveCount(0);
});

const alphaDaily = {
  'Time Series (Daily)': Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [
      new Date(Date.UTC(2025, 10, 1 + i)).toISOString().slice(0, 10),
      { '1. open': `${100 + i}`, '2. high': `${102 + i}`, '3. low': `${99 + i}`, '4. close': `${101 + i}`, '5. volume': '1000' },
    ]),
  ),
};

async function mockAlpha(page: Page, body: unknown) {
  const urls: URL[] = [];
  await page.route('https://www.alphavantage.co/query*', (route) => {
    urls.push(new URL(route.request().url()));
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: body });
  });
  return urls;
}

async function openFairfax(page: Page) {
  await page.goto('/#/graficas');
  await page.keyboard.press('/');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.fill('FFH');
  await expect(page.getByRole('option', { name: /Fairfax/ })).toHaveCount(1);
  await search.press('Enter');
  await expect(search).toHaveValue('CA:FFH');
}

test('con clave de Alpha Vantage, FFH carga cierres sin pasar por Twelve Data', async ({ page, mock: _mock }) => {
  const urls = await mockAlpha(page, alphaDaily);
  let twelve = 0;
  await page.route('https://api.twelvedata.com/time_series*', (route) => {
    twelve++;
    return route.abort();
  });
  await page.addInitScript(() => localStorage.setItem('kairos:alphavantage:key', 'alfa'));
  await openFairfax(page);
  await expect.poll(() => urls.length).toBeGreaterThan(0);
  expect(urls[0].searchParams.get('symbol')).toBe('FFH.TRT');
  expect(urls[0].searchParams.get('function')).toBe('TIME_SERIES_DAILY');
  await expect(page.getByRole('button', { name: 'Tendencia' })).toBeEnabled();
  await expect(page.getByText('necesitan un plan de pago')).toHaveCount(0);
  expect(twelve).toBe(0);
});

test('la clave de Alpha Vantage se puede guardar desde el aviso de Toronto', async ({ page, mock: _mock }) => {
  const urls = await mockAlpha(page, alphaDaily);
  await page.route('https://api.twelvedata.com/time_series*', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 'error', code: 403, message: 'Symbol not available with your plan' },
    }),
  );
  await page.addInitScript(() => localStorage.setItem('kairos:twelvedata:key', 'buena'));
  await openFairfax(page);
  await page.getByLabel('Clave de Alpha Vantage').fill('alfa');
  await page.getByRole('button', { name: 'Guardar clave de Alpha Vantage' }).click();
  await expect.poll(() => urls.length).toBeGreaterThan(0);
  await expect(page.getByText('necesitan un plan de pago')).toHaveCount(0);
});

test('el aviso de cupo de Alpha Vantage no enseña la clave', async ({ page, mock: _mock }) => {
  await mockAlpha(page, { Information: 'Your API key secretisima has reached the daily limit' });
  await page.addInitScript(() => localStorage.setItem('kairos:alphavantage:key', 'secretisima'));
  await openFairfax(page);
  await expect(page.locator('.error').filter({ hasText: 'Has agotado las consultas de hoy' })).not.toHaveCount(0);
  await expect(page.getByText('secretisima')).toHaveCount(0);
});

test('al volver de 1y a 1d el gráfico se vuelve a encuadrar', async ({ page, mock: _mock }, info) => {
  await mockAlpha(page, alphaDaily);
  await page.addInitScript(() => localStorage.setItem('kairos:alphavantage:key', 'alfa'));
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

test('la clave de Alpha Vantage también se guarda con Intro', async ({ page, mock: _mock }) => {
  const urls = await mockAlpha(page, alphaDaily);
  await page.route('https://api.twelvedata.com/time_series*', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 'error', code: 403, message: 'Symbol not available with your plan' },
    }),
  );
  await page.addInitScript(() => localStorage.setItem('kairos:twelvedata:key', 'buena'));
  await openFairfax(page);
  await page.getByLabel('Clave de Alpha Vantage').fill('alfa');
  await page.getByLabel('Clave de Alpha Vantage').press('Enter');
  await expect.poll(() => urls.length).toBeGreaterThan(0);
});

test('Ajustes confirma que la clave de Alpha Vantage está guardada', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
  const open = page.getByRole('button', { name: 'Ajustes', exact: true });
  const settings = page.getByRole('region', { name: 'Ajustes' });
  await open.click();
  const field = settings.getByLabel('Clave de Alpha Vantage');
  await field.fill('clave-alfa-1234');
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect(settings.getByText('Clave de Alpha Vantage guardada (termina en 1234).')).toBeVisible();
  await settings.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await open.click();
  await expect(settings.getByText('Clave de Alpha Vantage guardada (termina en 1234).')).toBeVisible();
});
