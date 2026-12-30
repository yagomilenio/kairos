import { describe, expect, it } from 'vitest';
import { parseNzxPrices } from './nzxplorer';

const row = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, volume: 10 });

describe('NZXplorer', () => {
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
