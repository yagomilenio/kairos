import type { Page } from '@playwright/test';
import { BINANCE_REST } from '../src/binance';
import { COINGECKO_REST } from '../src/coingecko';
import { expect, mockBinance, test } from './fixtures';

const CORS = { 'access-control-allow-origin': '*' };

/** Volumen en cotizacion por simbolo; los valores caen en tramos distintos de formatValue('compact'). */
const QUOTE_VOLUME: Record<string, string> = {
  BTCUSDT: '1234567890.5', // 1.23B
  ETHUSDT: '45600000', // 45.60M
  SOLUSDT: '987000', // 987.00K
  BNBUSDT: '5400000000', // 5.40B
};

/** Datos de CoinGecko por simbolo en minusculas. */
const COINS: Record<string, { id: string; name: string; cap: number; rank: number }> = {
  btc: { id: 'bitcoin', name: 'Bitcoin', cap: 1.2e12, rank: 1 }, // 1.20T
  eth: { id: 'ethereum', name: 'Ethereum', cap: 3.6e11, rank: 2 }, // 360.00B
  bnb: { id: 'binancecoin', name: 'BNB', cap: 8e10, rank: 4 }, // 80.00B
  sol: { id: 'solana', name: 'Solana', cap: 9e10, rank: 5 }, // 90.00B
};

/** Mock de /ticker/24hr: el parametro `symbols` es un array JSON, como en tickersUrl. */
async function mockTicker(page: Page): Promise<URL[]> {
  const requests: URL[] = [];
  await page.route(`${BINANCE_REST}/api/v3/ticker/24hr*`, async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const symbols = JSON.parse(url.searchParams.get('symbols') ?? '[]') as string[];
    const body = symbols
      .filter((s) => s in QUOTE_VOLUME)
      .map((symbol) => ({
        symbol,
        lastPrice: '100.0',
        priceChangePercent: '1.5',
        openPrice: '98.5',
        highPrice: '110.0',
        lowPrice: '90.0',
        prevClosePrice: '98.5',
        weightedAvgPrice: '100.0',
        volume: '1000',
        quoteVolume: QUOTE_VOLUME[symbol],
        bidPrice: '99.9',
        askPrice: '100.1',
        count: 1000,
      }));
    await route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
  });
  return requests;
}

async function mockCoinGecko(page: Page): Promise<URL[]> {
  const requests: URL[] = [];
  await page.route(`${COINGECKO_REST}/coins/markets*`, async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const wanted = (url.searchParams.get('symbols') ?? '').split(',').filter(Boolean);
    const body = wanted
      .filter((s) => s in COINS)
      .map((s) => ({
        id: COINS[s].id,
        symbol: s,
        name: COINS[s].name,
        market_cap: COINS[s].cap,
        market_cap_rank: COINS[s].rank,
      }));
    await route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
  });
  return requests;
}

async function openScreener(page: Page) {
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  const screener = page.getByRole('region', { name: 'Screener' });
  await expect(screener).toBeVisible();
  return screener;
}

async function enableColumns(screener: ReturnType<Page['getByRole']>, labels: string[]) {
  await screener.getByText('Columnas', { exact: true }).click();
  for (const label of labels) await screener.getByLabel(label, { exact: true }).check();
}

const rowOf = (screener: ReturnType<Page['getByRole']>, symbol: string) =>
  screener.locator('tbody tr', { hasText: symbol });

test('las columnas de ticker y de mercado cargan sus fuentes y se formatean', async ({ page }) => {
  await mockBinance(page);
  const tickerReqs = await mockTicker(page);
  const geckoReqs = await mockCoinGecko(page);

  const screener = await openScreener(page);

  // Con las columnas por defecto no hace falta ninguna de las dos fuentes.
  await expect(rowOf(screener, 'BTCUSDT')).not.toContainText('Cargando');
  expect(tickerReqs).toHaveLength(0);
  expect(geckoReqs).toHaveLength(0);

  await enableColumns(screener, ['Vol. 24h', 'Cap. mercado', 'Ranking']);

  await expect(rowOf(screener, 'BTCUSDT')).toContainText('1.23B');
  await expect(rowOf(screener, 'BTCUSDT')).toContainText('1.20T');
  await expect(rowOf(screener, 'ETHUSDT')).toContainText('45.60M');
  await expect(rowOf(screener, 'ETHUSDT')).toContainText('360.00B');
  await expect(rowOf(screener, 'SOLUSDT')).toContainText('987.00K');

  // Ticker y CoinGecko se piden en lote: una peticion por fuente con los 4 simbolos de la watchlist.
  expect(tickerReqs.length).toBeGreaterThan(0);
  expect(JSON.parse(tickerReqs[0].searchParams.get('symbols') ?? '[]')).toEqual([
    'BTCUSDT',
    'ETHUSDT',
    'SOLUSDT',
    'BNBUSDT',
  ]);
  expect(geckoReqs.length).toBeGreaterThan(0);
  expect((geckoReqs[0].searchParams.get('symbols') ?? '').split(',').sort()).toEqual(['bnb', 'btc', 'eth', 'sol']);

  // Ordenar por Ranking: el primer clic es ascendente (firstDir 'asc'), asi que BTC (1) va primero.
  await screener.getByRole('button', { name: 'Ranking', exact: true }).click();
  await expect(screener.getByRole('columnheader', { name: /Ranking/ })).toHaveAttribute('aria-sort', 'ascending');
  await expect(screener.locator('tbody tr').first()).toContainText('BTCUSDT');
  await expect(screener.locator('tbody tr').last()).toContainText('SOLUSDT');
});

test('si CoinGecko responde 429 se avisa y el resto de la tabla sigue funcionando', async ({ page }) => {
  await mockBinance(page);
  await mockTicker(page);
  await page.route(`${COINGECKO_REST}/coins/markets*`, (route) =>
    route.fulfill({ status: 429, contentType: 'application/json', headers: CORS, body: '{}' }),
  );

  const screener = await openScreener(page);
  await enableColumns(screener, ['Vol. 24h', 'Cap. mercado']);

  await expect(screener).toContainText('CoinGecko: CoinGecko 429');
  // La fuente que si funciona se pinta; la que fallo queda en blanco (raya), sin romper la fila.
  await expect(rowOf(screener, 'BTCUSDT')).toContainText('1.23B');
  await expect(rowOf(screener, 'BTCUSDT')).toContainText('\u2014');
  await expect(screener.getByText('Cargando')).toHaveCount(0);
});

test('Escape cierra el selector de columnas sin cambiar la herramienta de dibujo', async ({ page }) => {
  await mockBinance(page);
  await mockTicker(page);
  await mockCoinGecko(page);

  // La herramienta se elige en gráficas: con el screener abierto, la barra queda oculta.
  await page.goto('/#/graficas');
  const tools = page.locator('aside.tools');
  await tools.getByRole('button', { name: 'Rectángulo', exact: true }).click();
  await expect(tools.locator('button.on')).toHaveText('Rectángulo');

  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  const screener = page.getByRole('region', { name: 'Screener' });
  await expect(screener).toBeVisible();
  const picker = screener.locator('details.col-picker');
  await screener.getByText('Columnas', { exact: true }).click();
  await expect(picker).toHaveJSProperty('open', true);

  await page.keyboard.press('Escape');
  await expect(picker).toHaveJSProperty('open', false);
  // El Escape lo consume el selector: no llega al manejador global de App.
  await screener.getByRole('button', { name: '← Gráficas' }).click();
  await expect(tools.locator('button.on')).toHaveText('Rectángulo');

  // Con el selector cerrado, Escape vuelve a funcionar como antes.
  await page.keyboard.press('Escape');
  await expect(tools.locator('button.on')).toHaveText('Cursor');
});

test('cambiar de pestaña con el teclado cierra el selector de columnas', async ({ page }) => {
  await mockBinance(page);
  const screener = await openScreener(page);
  const picker = screener.locator('details.col-picker');
  await screener.getByText('Columnas', { exact: true }).click();
  await expect(picker).toHaveJSProperty('open', true);

  await screener.getByRole('tab', { name: 'Cripto' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(picker).toHaveJSProperty('open', false);
});

test('un clic fuera cierra el selector de columnas y uno dentro no', async ({ page }) => {
  await mockBinance(page);
  await mockTicker(page);
  await mockCoinGecko(page);

  const screener = await openScreener(page);
  const picker = screener.locator('details.col-picker');
  await screener.getByText('Columnas', { exact: true }).click();
  await expect(picker).toHaveJSProperty('open', true);

  await screener.getByLabel('Vol. 24h', { exact: true }).check();
  await expect(picker).toHaveJSProperty('open', true);

  await screener.getByText(/El rating y la tendencia/).click();
  await expect(picker).toHaveJSProperty('open', false);
});
