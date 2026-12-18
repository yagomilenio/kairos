import { describe, expect, it } from 'vitest';
import { bollinger, ema, kdj, macd, rsi, sma, type Candle } from './indicators';

const close = (a: number | null, b: number, digits = 8) => {
  expect(a).not.toBeNull();
  expect(a as number).toBeCloseTo(b, digits);
};

describe('sma', () => {
  it('calcula la media móvil y deja null el calentamiento', () => {
    const r = sma([1, 2, 3, 4, 5], 3);
    expect(r).toEqual([null, null, 2, 3, 4]);
  });
});

describe('ema', () => {
  it('se siembra con la SMA y aplica alpha = 2/(n+1)', () => {
    const r = ema([1, 2, 3, 4, 5], 3);
    expect(r.slice(0, 2)).toEqual([null, null]);
    close(r[2], 2);
    close(r[3], 3); // 4*0.5 + 2*0.5
    close(r[4], 4);
  });
  it('devuelve todo null si no hay datos suficientes', () => {
    expect(ema([1, 2], 3)).toEqual([null, null]);
  });
});

describe('rsi (Wilder)', () => {
  it('es 100 con una serie siempre creciente', () => {
    const r = rsi([1, 2, 3, 4, 5, 6], 3);
    expect(r.slice(0, 3)).toEqual([null, null, null]);
    expect(r[3]).toBe(100);
    expect(r[5]).toBe(100);
  });
  it('es 0 con una serie siempre decreciente', () => {
    const r = rsi([6, 5, 4, 3, 2, 1], 3);
    close(r[3], 0);
  });
  it('aplica el suavizado de Wilder tras la primera media', () => {
    // period 2: cambios +1, -1 -> gain=0.5 loss=0.5 -> RSI 50
    // siguiente +2: gain=(0.5*1+2)/2=1.25 loss=(0.5*1+0)/2=0.25 -> RS 5 -> 83.333...
    const r = rsi([10, 11, 10, 12], 2);
    close(r[2], 50);
    close(r[3], 100 - 100 / 6);
  });
});

describe('bollinger', () => {
  it('usa desviación poblacional', () => {
    const r = bollinger([1, 2, 3, 4, 5], 5, 2);
    const sd = Math.SQRT2; // varianza poblacional = 2
    close(r.mid[4], 3);
    close(r.upper[4], 3 + 2 * sd);
    close(r.lower[4], 3 - 2 * sd);
    expect(r.mid[3]).toBeNull();
  });
});

describe('macd', () => {
  it('alinea las series y hist = macd - signal', () => {
    const values = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 5 + i * 0.1);
    const r = macd(values);
    expect(r.macd).toHaveLength(60);
    expect(r.macd[24]).toBeNull();
    expect(r.macd[25]).not.toBeNull();
    expect(r.signal[32]).toBeNull();
    expect(r.signal[33]).not.toBeNull();
    for (let i = 33; i < 60; i++) {
      close(r.hist[i], (r.macd[i] as number) - (r.signal[i] as number), 10);
    }
  });
});

describe('kdj', () => {
  const mk = (i: number, c: number, h: number, l: number): Candle => ({
    time: i * 60000,
    open: c,
    high: h,
    low: l,
    close: c,
    volume: 1,
  });
  it('cierra en el máximo del rango -> RSV 100 y K sube desde 50', () => {
    const candles = [mk(0, 10, 11, 9), mk(1, 11, 12, 10), mk(2, 12, 12, 10)];
    const r = kdj(candles, 3);
    // RSV = (12-9)/(12-9)*100 = 100; K = (2*50+100)/3 = 66.666..
    close(r.k[2], 200 / 3);
    close(r.d[2], (2 * 50 + 200 / 3) / 3);
    close(r.j[2], 3 * (200 / 3) - 2 * ((100 + 200 / 3) / 3));
    expect(r.k[1]).toBeNull();
  });
});
