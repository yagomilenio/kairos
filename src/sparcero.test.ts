import { describe, expect, it } from 'vitest';
import { isSparceroSymbol, parseSparceroCandles } from './sparcero';

describe('Sparcero', () => {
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
