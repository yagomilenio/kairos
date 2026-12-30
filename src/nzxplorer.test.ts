import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchNzxCandles, NZX_KEY_STORAGE, parseNzxPrices } from './nzxplorer';

const row = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, volume: 10 });

describe('NZXplorer', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('manda la clave en la cabecera y no en la URL', async () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === NZX_KEY_STORAGE ? 'propia' : null), setItem: () => {} });
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ prices: [row('2026-12-14', 0.39)] }));
    vi.stubGlobal('fetch', fetch);
    await fetchNzxCandles('NZ:AIR', '1d');
    expect(String(fetch.mock.calls[0][0])).not.toContain('propia');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ 'X-API-Key': 'propia' });
  });

  it('ordena los cierres, con o sin envoltorio data', () => {
    const prices = [row('2026-12-14', 0.39), row('2026-12-11', 0.38)];
    for (const body of [{ prices }, { data: { prices } }]) {
      expect(parseNzxPrices(body).map((c) => c.close)).toEqual([0.38, 0.39]);
    }
  });

  it('falla si no hay precios o la respuesta es otra', () => {
    expect(() => parseNzxPrices({ prices: [] })).toThrow();
    expect(() => parseNzxPrices({ error: 'x' })).toThrow();
  });
});
