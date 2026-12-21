import { describe, expect, it } from 'vitest';
import { percentChange, rebaseToMain } from './compare';
import type { Candle } from './indicators';

const c = (time: number, close: number): Candle => ({ time, open: close, high: close, low: close, close, volume: 1 });

describe('compare: rebaseToMain', () => {
  it('reescala para que la primera vela común valga lo mismo que en el principal', () => {
    const main = [c(0, 100), c(1, 110), c(2, 90)];
    const other = [c(0, 2), c(1, 4), c(2, 1)];
    expect(rebaseToMain(main, other)).toEqual([
      { time: 0, value: 100 },
      { time: 1, value: 200 },
      { time: 2, value: 50 },
    ]);
  });

  it('la referencia es la primera vela común, no la primera del otro', () => {
    const main = [c(10, 100), c(11, 120)];
    const other = [c(9, 7), c(10, 5), c(11, 10)];
    expect(rebaseToMain(main, other)).toEqual([
      { time: 10, value: 100 },
      { time: 11, value: 200 },
    ]);
  });

  it('descarta los instantes que no están en el principal', () => {
    const main = [c(0, 10), c(2, 10)];
    const other = [c(0, 1), c(1, 5), c(2, 1)];
    expect(rebaseToMain(main, other).map((p) => p.time)).toEqual([0, 2]);
  });

  it('sin velas en común devuelve vacío', () => {
    expect(rebaseToMain([c(0, 1)], [c(5, 1)])).toEqual([]);
    expect(rebaseToMain([], [c(0, 1)])).toEqual([]);
    expect(rebaseToMain([c(0, 1)], [])).toEqual([]);
  });

  it('si el cierre de referencia no es positivo devuelve vacío en lugar de infinitos', () => {
    expect(rebaseToMain([c(0, 10)], [c(0, 0)])).toEqual([]);
    expect(rebaseToMain([c(0, 10)], [c(0, -1)])).toEqual([]);
  });

  it('no muta las entradas', () => {
    const main = [c(0, 100)];
    const other = [c(0, 2)];
    rebaseToMain(main, other);
    expect(main[0].close).toBe(100);
    expect(other[0].close).toBe(2);
  });

  it('con ancla, el factor sale de esa vela y se devuelven también las anteriores', () => {
    const main = [c(0, 100), c(1, 110), c(2, 90)];
    const other = [c(0, 4), c(1, 2), c(2, 1)];
    expect(rebaseToMain(main, other, 1)).toEqual([
      { time: 0, value: 220 },
      { time: 1, value: 110 },
      { time: 2, value: 55 },
    ]);
  });

  it('con ancla, cargar velas más antiguas no cambia el valor de las posteriores', () => {
    const main = [c(0, 10), c(1, 20), c(2, 100), c(3, 120)];
    const corta = rebaseToMain(main, [c(2, 5), c(3, 6)], 2);
    const larga = rebaseToMain(main, [c(0, 1), c(1, 2), c(2, 5), c(3, 6)], 2);
    expect(corta).toEqual([
      { time: 2, value: 100 },
      { time: 3, value: 120 },
    ]);
    expect(larga.filter((p) => p.time >= 2)).toEqual(corta);
  });

  it('si el ancla no está en ambas series, usa la primera vela común', () => {
    const main = [c(10, 100), c(11, 120)];
    const other = [c(10, 5), c(11, 10)];
    expect(rebaseToMain(main, other, 99)).toEqual(rebaseToMain(main, other));
    expect(rebaseToMain(main, other, undefined)).toEqual(rebaseToMain(main, other));
  });
});

describe('compare: percentChange', () => {
  it('calcula el cambio entre primera y última', () => {
    expect(percentChange([c(0, 100), c(1, 50), c(2, 150)])).toBe(50);
    expect(percentChange([c(0, 200), c(1, 100)])).toBe(-50);
  });

  it('devuelve null sin datos o con base no positiva', () => {
    expect(percentChange([])).toBeNull();
    expect(percentChange([c(0, 0), c(1, 5)])).toBeNull();
  });
});
