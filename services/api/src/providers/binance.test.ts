import { describe, expect, it, vi } from 'vitest';
import { createBinance } from './binance';

const json = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const month = (y: number, m: number, high: string) => [Date.UTC(y, m, 1), '10', high, '5', '11', '2'];

describe('adaptador de Binance', () => {
  it('agrupa 1y desde las velas mensuales y respeta before', async () => {
    const fetch = json([month(2024, 0, '20'), month(2024, 1, '30'), month(2025, 0, '40')]);
    const api = createBinance({ fetch });

    const rows = await api.candles({ symbol: 'BTCUSDT', interval: '1y', limit: 10, before: Date.UTC(2025, 0, 1) });

    expect(rows).toEqual([{ time: Date.UTC(2024, 0, 1), open: 10, high: 30, low: 5, close: 11, volume: 4 }]);
    expect(String(fetch.mock.calls[0][0])).toContain('interval=1M');
    expect(String(fetch.mock.calls[0][0])).not.toContain('endTime');
  });

  it.each([
    [400, { code: -1121 }, 'not_found'],
    [418, {}, 'quota_exceeded'],
    [429, {}, 'quota_exceeded'],
    [500, {}, 'upstream_error'],
  ])('traduce HTTP %i', async (status, body, code) => {
    const api = createBinance({ fetch: json(body, status) });

    await expect(api.quote('BTCUSDT')).rejects.toMatchObject({ code });
  });

  it('llama a Binance con una URL completa', async () => {
    const fetch = json([month(2024, 0, '20')]);

    await createBinance({ fetch }).candles({ symbol: 'BTCUSDT', interval: '1d', limit: 1 });

    expect(String(fetch.mock.calls[0][0])).toMatch(/^https:\/\/data-api\.binance\.vision\/api\/v3\/klines\?/);
  });

  it('rechaza un símbolo no válido sin llamar a Binance', async () => {
    const fetch = json([]);

    await expect(createBinance({ fetch }).quote('US:AAPL')).rejects.toMatchObject({ code: 'bad_request' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
