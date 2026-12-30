import { describe, expect, it, vi } from 'vitest';
import { createOanor } from '.';
import { AE } from './ae';

const ok = (data: unknown) => Response.json({ success: true, data });
const setup = (respond: () => Response) => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => respond());
  const url = () => new URL(String(fetch.mock.calls[0][0]));
  return { api: createOanor({ key: 'k', fetch }, [AE]), fetch, url };
};
const bar = (time: string, open: number, high: number, low: number, close: number) => ({ time, open, high, low, close, volume: 10 });

describe('oanor Emiratos', () => {
  it('cotiza en dírhams con el cierre anterior', async () => {
    const row = { price: 14.56, change: -0.02, change_percent: -0.14, open: 14.58, high: 14.72, low: 14.48, market_time: '2026-12-29T10:59:00Z' };
    const { api, url } = setup(() => ok({ quotes: [row] }));
    await expect(api.quote('AE:EMAAR')).resolves.toEqual({
      price: 14.56,
      time: Date.UTC(2026, 11, 29, 10, 59),
      currency: 'AED',
      changePercent: -0.14,
      open: 14.58,
      high: 14.72,
      low: 14.48,
      previousClose: 14.58,
    });
    expect(url().pathname).toBe('/uae-stock-api/v1/quote');
    expect(url().searchParams.get('codes')).toBe('EMAAR');
  });

  it('da not_found con un símbolo inexistente o sin cotización', async () => {
    const unknown = setup(() => Response.json({ success: false }, { status: 404 }));
    await expect(unknown.api.quote('AE:ZZZZ')).rejects.toMatchObject({ code: 'not_found' });
    await expect(unknown.api.candles({ symbol: 'AE:ZZZZ', interval: '1d', limit: 5 })).rejects.toMatchObject({ code: 'not_found' });
    const empty = setup(() => ok({ quotes: [] }));
    await expect(empty.api.quote('AE:ZZZZ')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('busca por código o nombre con una sola llamada', async () => {
    const results = [
      { ticker: 'EMAARDEV', company: 'Emaar Development PJSC', exchange: 'DFM' },
      { ticker: 'EMAAR', company: 'Emaar Properties', exchange: 'DFM' },
      { ticker: 'TAKAFUL_EM', company: 'Takaful Emarat', exchange: 'DFM' },
      { ticker: 'IHC', company: 'International Holding', exchange: 'ADX' },
    ];
    const { api, fetch } = setup(() => ok({ results }));
    expect((await api.search('emaar')).map((m) => m.symbol)).toEqual(['AE:EMAAR', 'AE:EMAARDEV']);
    await expect(api.search('holding')).resolves.toEqual([
      { provider: 'oanor', symbol: 'AE:IHC', name: 'International Holding', exchange: 'ADX', type: 'stock', currency: 'AED' },
    ]);
    await expect(api.search('takaful')).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('no guarda un listado fallido', async () => {
    let calls = 0;
    const { api } = setup(() => (calls++ ? ok({ results: [] }) : new Response('', { status: 429 })));
    await expect(api.search('a')).rejects.toMatchObject({ code: 'quota_exceeded' });
    await expect(api.search('a')).resolves.toEqual([]);
  });

  it('pide velas nativas anteriores a `before`', async () => {
    const { api, url } = setup(() => ok({ bars: [bar('2026-12-28T06:00:00Z', 1, 3, 1, 2), bar('2026-12-29T06:00:00Z', 2, 4, 2, 3)] }));
    const before = Date.UTC(2026, 11, 29, 6);
    await expect(api.candles({ symbol: 'AE:EMAAR', interval: '1d', limit: 2, before })).resolves.toEqual([
      { time: Date.UTC(2026, 11, 28, 6), open: 1, high: 3, low: 1, close: 2, volume: 10 },
    ]);
    expect(Object.fromEntries(url().searchParams)).toEqual({ code: 'EMAAR', interval: '1d', limit: '2', to: '2026-12-29T05:59:59Z' });
  });

  it('agrupa las semanas, con el domingo antiguo en la siguiente', async () => {
    const bars = [
      bar('2021-06-03T06:00:00Z', 1, 2, 1, 2),
      bar('2021-06-06T06:00:00Z', 5, 9, 4, 6),
      bar('2021-06-07T06:00:00Z', 6, 8, 3, 7),
    ];
    const { api, url } = setup(() => ok({ bars }));
    await expect(api.candles({ symbol: 'AE:EMAAR', interval: '1w', limit: 5 })).resolves.toEqual([
      { time: Date.UTC(2021, 4, 31), open: 1, high: 2, low: 1, close: 2, volume: 10 },
      { time: Date.UTC(2021, 5, 7), open: 5, high: 9, low: 3, close: 7, volume: 20 },
    ]);
    expect(url().searchParams.get('interval')).toBe('1d');
    expect(url().searchParams.get('limit')).toBe('30');
  });

  it('descarta el mes más antiguo si la respuesta llega recortada', async () => {
    const bars = Array.from({ length: 24 }, (_, i) => bar(new Date(Date.UTC(2026, 10, 20 + i, 6)).toISOString(), 1, 2, 1, 2));
    const { api } = setup(() => ok({ bars }));
    const months = await api.candles({ symbol: 'AE:EMAAR', interval: '1M', limit: 1 });
    expect(months).toEqual([{ time: Date.UTC(2026, 11, 1), open: 1, high: 2, low: 1, close: 2, volume: 130 }]);
  });

  it('rechaza los intervalos que no sirve sin gastar cupo', async () => {
    const { api, fetch } = setup(() => ok({ bars: [] }));
    await expect(api.candles({ symbol: 'AE:EMAAR', interval: '4h', limit: 5 })).rejects.toMatchObject({ code: 'bad_request' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
