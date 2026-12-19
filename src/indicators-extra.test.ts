import { describe, expect, it } from 'vitest';
import { adx, atr, cci, momentum, stochastic, trueRange, williamsR, type Candle } from './indicators';

const bar = (i: number, close: number, high = close, low = close): Candle => ({
  time: i * 1000,
  open: close,
  high,
  low,
  close,
  volume: 100,
});

/** Cierre i+1, máximo cierre+1, mínimo cierre-1: sube 1 por vela con rango 2. */
const rising = (n: number) => Array.from({ length: n }, (_, i) => bar(i, i + 1, i + 2, i));
/** Cierra siempre en el máximo del rango: cierre i+1, máximo i+1, mínimo i. */
const closingAtHigh = (n: number) => Array.from({ length: n }, (_, i) => bar(i, i + 1, i + 1, i));
const flatBars = (n: number, p = 10) => Array.from({ length: n }, (_, i) => bar(i, p));
const last = <T,>(a: (T | null)[]) => a[a.length - 1];

describe('trueRange / atr', () => {
  it('la primera vela usa high - low y las demás incluyen el hueco con el cierre previo', () => {
    const c = [bar(0, 10, 12, 9), bar(1, 20, 21, 19)];
    expect(trueRange(c)).toEqual([3, 11]);
  });
  it('con rango constante de 2 el ATR es 2', () => {
    const a = atr(rising(30), 14);
    expect(a.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(last(a)).toBeCloseTo(2, 10);
  });
  it('devuelve todo null con datos insuficientes', () => {
    expect(atr(rising(14), 14).every((v) => v === null)).toBe(true);
  });
});

describe('stochastic', () => {
  it('cerrando siempre en el máximo da %K y %D de 100', () => {
    const s = stochastic(closingAtHigh(30));
    expect(last(s.k)).toBeCloseTo(100, 10);
    expect(last(s.d)).toBeCloseTo(100, 10);
  });
  it('rango plano da 50', () => {
    expect(last(stochastic(flatBars(30)).k)).toBe(50);
  });
  it('no hay valores antes de tener kPeriod + smoothK - 1 velas', () => {
    const s = stochastic(rising(30), 14, 3, 3);
    expect(s.k[14]).toBeNull();
    expect(s.k[15]).not.toBeNull();
  });
});

describe('cci / williamsR / momentum', () => {
  it('CCI con precio plano es 0', () => {
    expect(last(cci(flatBars(30)))).toBe(0);
  });
  it('CCI positivo cuando el precio sube', () => {
    expect(last(cci(rising(40)))!).toBeGreaterThan(0);
  });
  it('Williams %R cerrando en el máximo es 0 y plano es -50', () => {
    expect(last(williamsR(closingAtHigh(30)))!).toBeCloseTo(0, 10);
    expect(last(williamsR(flatBars(30)))).toBe(-50);
  });
  it('Momentum de una rampa 1..n con periodo 10 es 10', () => {
    const closes = Array.from({ length: 20 }, (_, i) => i + 1);
    const m = momentum(closes, 10);
    expect(m[9]).toBeNull();
    expect(last(m)).toBe(10);
  });
});

describe('adx', () => {
  it('tendencia alcista limpia: +DI 50, -DI 0, ADX 100', () => {
    const r = adx(rising(60), 14);
    expect(last(r.plusDi)).toBeCloseTo(50, 8);
    expect(last(r.minusDi)).toBeCloseTo(0, 8);
    expect(last(r.adx)).toBeCloseTo(100, 8);
  });
  it('el primer ADX aparece en el índice 2 * period - 1', () => {
    const r = adx(rising(60), 14);
    expect(r.adx[26]).toBeNull();
    expect(r.adx[27]).not.toBeNull();
  });
  it('sin movimiento ADX es 0', () => {
    expect(last(adx(flatBars(60), 14).adx)).toBe(0);
  });
  it('devuelve todo null con datos insuficientes', () => {
    expect(adx(rising(27), 14).adx.every((v) => v === null)).toBe(true);
  });
});
