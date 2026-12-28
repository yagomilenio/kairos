import { describe, expect, it } from 'vitest';
import { toEur } from './fx';

const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
const candle = (d: string, v: number) => ({ time: day(d), open: v, high: v, low: v, close: v, volume: 7 });
const rates = [candle('2026-01-02', 2), candle('2026-01-03', 4), candle('2026-02-01', 5)];

describe('toEur', () => {
  it('usa el cambio de la fecha de cada vela y no toca el volumen', () => {
    const out = toEur([candle('2026-01-02', 100), candle('2026-01-03', 100)], rates, '1d');
    expect(out.map((c) => c.close)).toEqual([50, 25]);
    expect(out[0].volume).toBe(7);
  });

  it('en velas mensuales usa el último cambio del mes', () => {
    expect(toEur([candle('2026-01-01', 100)], rates, '1M')[0].close).toBe(25);
  });

  it('descarta las velas sin cambio conocido', () => {
    expect(toEur([candle('2025-12-31', 100)], rates, '1d')).toEqual([]);
  });
});
