import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

async function openStocks(page: Page) {
  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  await page.getByRole('tab', { name: 'Acciones' }).click();
  return page.getByRole('tabpanel', { name: 'Acciones' });
}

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
  await page.goto('/#/graficas');
  const panel = await openStocks(page);
  await panel.getByLabel('Clave de Finnhub').fill('clave-de-prueba');
  await panel.getByRole('button', { name: 'Guardar y cargar' }).click();
  await expect(panel.locator('tbody tr')).toHaveCount(10);
  await expect(panel.getByRole('cell', { name: 'Empresa AAPL' })).toBeVisible();
});

test('el mercado español carga el screener de TradingView sin pedir clave', async ({ page }) => {
  await page.route('https://www.tradingview-widget.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>screener</p>' }),
  );
  await page.goto('/#/graficas');
  const panel = await openStocks(page);
  await panel.getByRole('button', { name: 'España' }).click();
  await expect(panel.locator('iframe[title="Screener de España"]')).toHaveAttribute('src', /spain/);
  await expect(panel.getByLabel('Clave de Finnhub')).toHaveCount(0);
});

test('una acción en el gráfico pide la clave, deja corregirla y carga', async ({ page }) => {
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
  let requests = 0;
  await page.route('https://finnhub.io/**', (route) => {
    requests++;
    return route.fulfill({ json: { c: 100, dp: 1.5 } });
  });
  await page.addInitScript(() => localStorage.setItem('kairos:stocks:key', 'clave-de-prueba'));
  await page.goto('/#/graficas');
  await expect(page.getByRole('button', { name: 'Acciones', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Screener', exact: true }).click();

  const crypto = page.getByRole('tab', { name: 'Cripto' });
  const stocks = page.getByRole('tab', { name: 'Acciones' });
  await expect(crypto).toHaveAttribute('aria-selected', 'true');
  // Sin visitar la pestaña de acciones no se gasta cuota de Finnhub.
  await expect(page.getByRole('tabpanel', { name: 'Cripto' }).locator('tbody tr')).toHaveCount(4);
  expect(requests).toBe(0);

  await crypto.focus();
  await page.keyboard.press('ArrowRight');
  await expect(stocks).toBeFocused();
  await expect(stocks).toHaveAttribute('aria-selected', 'true');
  const panel = page.getByRole('tabpanel', { name: 'Acciones' });
  await expect(panel.locator('tbody tr')).toHaveCount(10);
  await expect(page.getByRole('tabpanel', { name: 'Cripto' })).toBeHidden();
  const loaded = requests;

  await crypto.click();
  await expect(panel).toBeHidden();
  await stocks.click();
  await expect(panel.locator('tbody tr')).toHaveCount(10);
  expect(requests).toBe(loaded);

  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Screener' })).toHaveCount(0);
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
