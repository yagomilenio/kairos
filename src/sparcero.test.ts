import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSparceroSymbol, parseSparceroCandles, SPARCERO_KEY_STORAGE, sparceroGet } from './sparcero';

describe('Sparcero', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('manda la clave en la cabecera y no en la URL', async () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === SPARCERO_KEY_STORAGE ? 'propia' : null) });
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({}));
    vi.stubGlobal('fetch', fetch);
    await sparceroGet('candles', { isin: 'DE0007164600' });
    expect(String(fetch.mock.calls[0][0])).not.toContain('propia');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ 'X-Api-Key': 'propia' });
  });

  it('reconoce los símbolos de sus bolsas', () => {
    expect(isSparceroSymbol('XETR:DE0007164600')).toBe(true);
    expect(isSparceroSymbol('US:AAPL')).toBe(false);
  });

  it('usa la divisa con más velas y pasa la hora a milisegundos', () => {
    const body = {
      series: [
        { candles: [[100, 1, 2, 0.5, 1.5, 10]] },
        {
          candles: [
            [100, 10, 12, 9, 11, 5],
            [160, 11, 13, 10, 12, 6],
          ],
        },
      ],
    };
    expect(parseSparceroCandles(body)).toEqual([
      { time: 100_000, open: 10, high: 12, low: 9, close: 11, volume: 5 },
      { time: 160_000, open: 11, high: 13, low: 10, close: 12, volume: 6 },
    ]);
  });

  it('rechaza una respuesta sin series', () => {
    expect(() => parseSparceroCandles({})).toThrow();
  });
});
