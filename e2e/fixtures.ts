import { test as base, expect, type Page, type Route } from '@playwright/test';
import { INTERVAL_MS, type Interval } from '../src/binance';

const REST = '**/relay/binance';
const WS = '**/stream/**';

// Instante fijo para que los datos sean deterministas entre ejecuciones.
const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);

/** Fila con el formato de /api/v3/klines, con un precio que oscila de forma determinista. */
function row(openTime: number, iv: number, i: number): unknown[] {
  const base = 60_000 + Math.sin(i / 14) * 2_500 + Math.sin(i / 3) * 300;
  const open = base;
  const close = base + Math.cos(i / 2) * 150;
  const high = Math.max(open, close) + 120;
  const low = Math.min(open, close) - 120;
  const vol = 50 + ((i * 37) % 90);
  return [openTime, open.toFixed(2), high.toFixed(2), low.toFixed(2), close.toFixed(2), String(vol), openTime + iv - 1, '0', 0, '0', '0', '0'];
}

/** Devuelve `limit` velas que terminan en `endTime` (inclusive) o en la última cerrada. */
export function klines(interval: string, limit: number, endTime?: number): unknown[] {
  const iv = INTERVAL_MS[interval as Interval];
  if (iv === undefined) throw new Error(`intervalo desconocido en el mock: ${interval}`);
  const lastOpen = endTime !== undefined ? Math.floor(endTime / iv) * iv : Math.floor(NOW / iv) * iv;
  const out: unknown[] = [];
  for (let k = limit - 1; k >= 0; k--) {
    const t = lastOpen - k * iv;
    out.push(row(t, iv, Math.round(t / iv)));
  }
  return out;
}

export const candles = [1, 2, 3].map((d) => ({ time: Date.UTC(2025, 11, d), open: 100, high: 110, low: 90, close: 105, volume: 1000 }));

export function apiReply(route: Route, json: unknown, status = 200) {
  const ok = route.request().headers()['x-api-token'] === 'buena';
  return route.fulfill({
    status: ok ? status : 403,
    headers: { 'access-control-allow-origin': '*' },
    json: ok ? json : { code: 'forbidden', message: 'Falta el token de la API o no es válido' },
  });
}

export interface Mock {
  /** Peticiones a /klines recibidas, en orden. */
  requests: URL[];
}

export async function mockBinance(page: Page): Promise<Mock> {
  const mock: Mock = { requests: [] };
  await page.route(`${REST}/api/v3/klines*`, async (route) => {
    const url = new URL(route.request().url());
    mock.requests.push(url);
    const interval = url.searchParams.get('interval') ?? '1h';
    const limit = Number(url.searchParams.get('limit') ?? 1000);
    const end = url.searchParams.get('endTime');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(klines(interval, limit, end ? Number(end) : undefined)),
    });
  });
  // Lista de mercados del buscador.
  await page.route(`${REST}/api/v3/ticker/24hr*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(
        ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'].map((symbol, i) => ({ symbol, openPrice: '100', lastPrice: '101', quoteVolume: String(1000 - i) })),
      ),
    }),
  );
  // Búsqueda de acciones, que sigue pasando por el relay.
  await page.route('**/relay/twelvedata/**', (route) => {
    const url = new URL(route.request().url());
    const body = {
          data:
            url.searchParams.get('symbol') === 'AAPL'
              ? [{ symbol: 'AAPL', instrument_name: 'Apple Inc', exchange: 'NASDAQ', country: 'United States' }]
              : url.searchParams.get('symbol') === 'FFH'
                ? [
                    { symbol: 'FFH', instrument_name: 'Fairfax Financial Holdings Limited', exchange: 'TSX', country: 'Canada' },
                    { symbol: 'FFH', instrument_name: 'Fairfax Financial Holdings Ltd.', exchange: 'NEO', country: 'Canada' },
                  ]
                : [],
    };
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: body });
  });
  // API propia: tres velas diarias fijas; sin el token «buena» responde 403.
  await page.route('**/v1/candles*', (route) => apiReply(route, candles));
  await page.route('**/v1/quote*', (route) => apiReply(route, { price: 105, changePercent: 1, time: candles[2]!.time }));
  // El WebSocket se acepta y se deja en silencio: no hay tráfico real.
  await page.routeWebSocket(WS, () => {});
  return mock;
}

// auto: ningún test debe depender de la red real (Binance/Twelve Data); sin esto,
// los que no pedían el mock fallaban donde Binance no responde.
export const test = base.extend<{ mock: Mock }>({
  mock: [
    async ({ page }, use) => {
      const mock = await mockBinance(page);
      await use(mock);
    },
    { auto: true },
  ],
});

export { expect };
