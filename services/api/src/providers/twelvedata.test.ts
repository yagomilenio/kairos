import { describe, expect, it, vi } from 'vitest';
import { createTwelveData } from './twelvedata';

const reply = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));
const row = (datetime: string, close: string) => ({ datetime, open: '1', high: '2', low: '0.5', close });

describe('adaptador Twelve Data', () => {
  it('devuelve las velas en orden ascendente', async () => {
    const fetch = reply({ values: [row('2026-12-22', '2'), row('2026-12-21', '1')] });
    const candles = await createTwelveData({ key: 'k', fetch }).candles({ symbol: 'CA:FFH', interval: '1d', limit: 2 });
    expect(candles.map((c) => c.close)).toEqual([1, 2]);
    expect(String(fetch.mock.calls[0]![0])).toContain('exchange=TSX');
    expect(String(fetch.mock.calls[0]![0])).toMatch(/^https:\/\/api\.twelvedata\.com\/time_series\?/);
  });

  it('construye 1y desde las velas mensuales', async () => {
    const fetch = reply({ values: [row('2025-02-01', '2'), row('2025-01-01', '1')] });
    const candles = await createTwelveData({ key: 'k', fetch }).candles({ symbol: 'US:AAPL', interval: '1y', limit: 5 });
    expect(candles).toHaveLength(1);
    expect(candles[0]).toMatchObject({ time: Date.UTC(2025, 0, 1), close: 2 });
    expect(String(fetch.mock.calls[0]![0])).toContain('interval=1month');
  });

  it.each([
    [401, 'not_configured'],
    [403, 'plan_restricted'],
    [429, 'quota_exceeded'],
    [404, 'no_data'],
  ])('traduce el error %i del cuerpo', async (code, expected) => {
    const fetch = reply({ status: 'error', code, message: 'detalle con apikey=secreta' });
    const error = await createTwelveData({ key: 'secreta', fetch }).quote('US:AAPL').catch((e: Error) => e);
    expect(error).toMatchObject({ code: expected });
    expect((error as Error).message).not.toContain('secreta');
  });

  it('rechaza intervalos y símbolos que no sirve', async () => {
    const fetch = reply({});
    const adapter = createTwelveData({ key: 'k', fetch });
    await expect(adapter.candles({ symbol: 'US:AAPL', interval: '12h', limit: 1 })).rejects.toMatchObject({ code: 'bad_request' });
    await expect(adapter.quote('BTCUSDT')).rejects.toMatchObject({ code: 'bad_request' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
