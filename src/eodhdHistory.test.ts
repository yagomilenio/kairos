import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EODHD_KEY_STORAGE } from './eodhd';
import { fetchEodhdCandles, parseEodhdBars, usesEodhdHistory } from './eodhdHistory';

const bar = (date: string, close: number, adjusted_close = close) => ({ date, open: close, high: close, low: close, close, adjusted_close, volume: 10 });

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('EODHD, histórico', () => {
  it('solo se usa en sus mercados y con clave', () => {
    expect(usesEodhdHistory('CH:NESN')).toBe(false);
    store.set(EODHD_KEY_STORAGE, 'propia');
    expect(usesEodhdHistory('CH:NESN')).toBe(true);
    expect(usesEodhdHistory('US:AAPL')).toBe(false);
  });

  it.each([
    ['NO:EQNR', 'EQNR.OL'],
    ['AU:BHP', 'BHP.AU'],
    ['MX:WALMEX', 'WALMEX.MX'],
    ['CN:600519', '600519.SHG'],
    ['CN:000001', '000001.SHE'],
    ['KR:005930', '005930.KO'],
    ['TW:2330', '2330.TW'],
    ['AR:GGAL', 'GGAL.BA'],
    ['CL:SQM-B', 'SQM-B.SN'],
    ['PE:ALICORC1', 'ALICORC1.LIM'],
  ])('pide %s como %s', async (symbol, code) => {
    store.set(EODHD_KEY_STORAGE, 'propia');
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify([bar('2026-01-05', 1)])));
    vi.stubGlobal('fetch', fetch);
    await fetchEodhdCandles(symbol, '1d');
    expect(String(fetch.mock.calls[0][0])).toContain(`/relay/eodhd/eod/${code}?`);
  });

  it('ajusta toda la vela con la proporción del cierre', () => {
    expect(parseEodhdBars([bar('2026-01-05', 100, 50)])[0]).toMatchObject({ open: 50, high: 50, low: 50, close: 50 });
  });

  it('pide el símbolo .SW una sola vez y agrupa las semanas', async () => {
    store.set(EODHD_KEY_STORAGE, 'propia');
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify([bar('2026-01-05', 1), bar('2026-01-06', 2)])));
    vi.stubGlobal('fetch', fetch);
    expect(await fetchEodhdCandles('CH:NESN', '1d')).toHaveLength(2);
    expect(await fetchEodhdCandles('CH:NESN', '1w')).toEqual([{ time: Date.UTC(2026, 0, 5), open: 1, high: 2, low: 1, close: 2, volume: 20 }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toContain('/relay/eodhd/eod/NESN.SW?');
  });
});
