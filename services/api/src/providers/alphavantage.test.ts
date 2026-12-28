import { describe, expect, it, vi } from 'vitest';
import { createAlphaVantage } from './alphavantage';

const reply = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));
const bar = (close: string) => ({ '1. open': '1', '2. high': '3', '3. low': '1', '4. close': close, '5. volume': '10' });

describe('adaptador Alpha Vantage', () => {
  it('gasta una sola consulta para velas y precio', async () => {
    const fetch = reply({ 'Time Series (Daily)': { '2026-12-23': bar('3'), '2026-12-22': bar('2') } });
    const api = createAlphaVantage({ key: 'k', fetch });

    const candles = await api.candles({ symbol: 'CA:BBD.B', interval: '1d', limit: 10 });
    const quote = await api.quote('CA:BBD.B');

    expect(candles.map((c) => c.close)).toEqual([2, 3]);
    expect(quote).toMatchObject({ price: 3, changePercent: 50, currency: 'CAD' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0]![0])).toContain('symbol=BBD-B.TRT');
  });

  it('no repite tras agotar el cupo ni filtra la clave', async () => {
    const fetch = reply({ Information: 'Your API key secreta is limited to 25 requests per day' });
    const api = createAlphaVantage({ key: 'secreta', fetch });

    const first = await api.quote('CA:FFH').catch((e: Error) => e);
    const second = await api.quote('CA:FFH').catch((e: Error) => e);

    expect(first).toMatchObject({ code: 'quota_exceeded' });
    expect((first as Error).message).not.toContain('secreta');
    expect(second).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
