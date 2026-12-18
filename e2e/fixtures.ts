import { test as base, expect, type Page } from '@playwright/test';

const REST = 'https://data-api.binance.vision';
const WS = 'wss://data-stream.binance.vision/**';

const IV_MS: Record<string, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
};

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
  return [openTime, String(open), String(high), String(low), String(close), String(vol), openTime + iv - 1, '0', 0, '0', '0', '0'];
}

/** Devuelve `limit` velas que terminan en `endTime` (inclusive) o en la última cerrada. */
export function klines(interval: string, limit: number, endTime?: number): unknown[] {
  const iv = IV_MS[interval];
  const lastOpen = endTime !== undefined ? Math.floor(endTime / iv) * iv : Math.floor(NOW / iv) * iv;
  const out: unknown[] = [];
  for (let k = limit - 1; k >= 0; k--) {
    const t = lastOpen - k * iv;
    out.push(row(t, iv, Math.round(t / iv)));
  }
  return out;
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
  // El WebSocket se acepta y se deja en silencio: no hay tráfico real.
  await page.routeWebSocket(WS, () => {});
  return mock;
}

export const test = base.extend<{ mock: Mock }>({
  mock: async ({ page }, use) => {
    const mock = await mockBinance(page);
    await use(mock);
  },
});

export { expect };
