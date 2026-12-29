import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOanor } from '.';
import { ZA } from './za';

const reply = (data: unknown) => vi.fn<typeof fetch>(async () => Response.json({ success: true, data }));
const oanor = (fetch: typeof globalThis.fetch) => createOanor({ key: 'k', fetch }, [ZA]);
const bar = (date: string, open: number, high: number, low: number, close: number) => ({ date, open, high, low, close, volume: 10 });
const url = (fetch: ReturnType<typeof reply>) => String(fetch.mock.calls[0]![0]);

describe('oanor Sudáfrica', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T21:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('busca y antepone ZA:', async () => {
    const fetch = reply([{ symbol: 'NPN', name: 'Naspers Limited Class N', price: 710.46 }]);
    await expect(oanor(fetch).search('naspers')).resolves.toEqual([
      { provider: 'oanor', symbol: 'ZA:NPN', name: 'Naspers Limited Class N', exchange: 'JSE', currency: 'ZAR' },
    ]);
    expect(url(fetch)).toBe('https://api.oanor.com/jse-api/v1/market/search?q=naspers');
  });

  it('cotiza en rand sin convertir y deduce el cierre anterior', async () => {
    const fetch = reply({ price: 710.46, change: -3.54, change_pct: -0.4958, open: 715.6, high: 721.14, low: 708.24, currency: 'ZAR' });
    await expect(oanor(fetch).quote('ZA:NPN')).resolves.toEqual({
      price: 710.46,
      time: Date.parse('2026-12-29T21:00:00Z'),
      currency: 'ZAR',
      changePercent: -0.4958,
      open: 715.6,
      high: 721.14,
      low: 708.24,
      previousClose: 714,
    });
    expect(url(fetch)).toBe('https://api.oanor.com/jse-api/v1/stock/quote?symbol=NPN');
  });

  it('agrupa las velas diarias en semanas y respeta before', async () => {
    const items = [bar('2026-12-18', 1, 2, 1, 2), bar('2026-12-21', 3, 5, 3, 4), bar('2026-12-22', 4, 6, 2, 5)];
    const fetch = reply({ items });
    await expect(oanor(fetch).candles({ symbol: 'ZA:NPN', interval: '1w', limit: 5 })).resolves.toEqual([
      { time: Date.parse('2026-12-14'), open: 1, high: 2, low: 1, close: 2, volume: 10 },
      { time: Date.parse('2026-12-21'), open: 3, high: 6, low: 2, close: 5, volume: 20 },
    ]);
    expect(url(fetch)).toBe('https://api.oanor.com/jse-api/v1/stock/history?symbol=NPN&days=3650');
    const older = await oanor(fetch).candles({ symbol: 'ZA:NPN', interval: '1d', limit: 1, before: Date.parse('2026-12-22') });
    expect(older.map((c) => c.time)).toEqual([Date.parse('2026-12-21')]);
  });

  it('descarta el mes cortado por la ventana y construye años', async () => {
    const fetch = reply({ items: [bar('2016-12-30', 9, 9, 9, 9), bar('2025-03-03', 1, 3, 1, 2), bar('2025-04-01', 2, 4, 2, 3)] });
    await expect(oanor(fetch).candles({ symbol: 'ZA:NPN', interval: '1y', limit: 5 })).resolves.toEqual([
      { time: Date.parse('2025-01-01'), open: 1, high: 4, low: 1, close: 3, volume: 20 },
    ]);
  });

  it('pide intradía con su intervalo y límite', async () => {
    const fetch = reply({ items: [{ time: '2026-12-29T14:00:00.000Z', open: 1, high: 2, low: 1, close: 2, volume: 7 }] });
    await expect(oanor(fetch).candles({ symbol: 'ZA:NPN', interval: '1h', limit: 900 })).resolves.toEqual([
      { time: Date.parse('2026-12-29T14:00:00Z'), open: 1, high: 2, low: 1, close: 2, volume: 7 },
    ]);
    expect(url(fetch)).toBe('https://api.oanor.com/jse-api/v1/stock/intraday?symbol=NPN&interval=60&limit=500');
  });

  it('no llama para intervalos que no existen', async () => {
    const fetch = reply({});
    await expect(oanor(fetch).candles({ symbol: 'ZA:NPN', interval: '4h', limit: 5 })).rejects.toMatchObject({ code: 'plan_restricted' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('traduce símbolo inexistente, cupo agotado y datos vacíos', async () => {
    const status = (code: number) => oanor(vi.fn<typeof fetch>(async () => Response.json({ success: false }, { status: code })));
    await expect(status(404).quote('ZA:ZZZZZZ')).rejects.toMatchObject({ code: 'not_found' });
    await expect(status(429).quote('ZA:NPN')).rejects.toMatchObject({ code: 'quota_exceeded' });
    await expect(oanor(reply({ items: [] })).candles({ symbol: 'ZA:NPN', interval: '1d', limit: 5 })).rejects.toMatchObject({ code: 'no_data' });
  });
});
