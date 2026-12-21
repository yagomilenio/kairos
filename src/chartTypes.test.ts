import { describe, expect, it } from 'vitest';
import type { Candle } from './indicators';
import { baselinePrice, CHART_TYPES, displayBars, heikinAshi, isChartType, priceScaleMargins } from './chartTypes';

const c = (time: number, open: number, high: number, low: number, close: number, volume = 1): Candle => ({
  time,
  open,
  high,
  low,
  close,
  volume,
});

describe('heikinAshi', () => {
  it('serie vacía devuelve vacío', () => {
    expect(heikinAshi([])).toEqual([]);
  });

  it('primera vela: open=(o+c)/2, close=(o+h+l+c)/4', () => {
    const [a] = heikinAshi([c(1000, 10, 14, 8, 12, 5)]);
    expect(a.open).toBe(11);
    expect(a.close).toBe(11);
    expect(a.high).toBe(14);
    expect(a.low).toBe(8);
    expect(a.time).toBe(1000);
    expect(a.volume).toBe(5);
  });

  it('velas siguientes: open=(openHA+closeHA)/2 de la anterior', () => {
    const out = heikinAshi([c(1, 10, 14, 8, 12), c(2, 12, 18, 11, 16)]);
    // HA0: open 11, close 11
    // HA1: close=(12+18+11+16)/4=14.25, open=(11+11)/2=11
    expect(out[1].open).toBe(11);
    expect(out[1].close).toBe(14.25);
    expect(out[1].high).toBe(18);
    expect(out[1].low).toBe(11);
  });

  it('high/low envuelven open y close HA aunque salgan del rango original', () => {
    const out = heikinAshi([c(1, 10, 10, 10, 10), c(2, 10, 10, 10, 30)]);
    for (const b of out) {
      expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close));
      expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close));
    }
  });

  it('no muta la entrada y conserva longitud, tiempos y volumen', () => {
    const src = [c(1, 1, 2, 0.5, 1.5, 7), c(2, 1.5, 3, 1, 2, 9), c(3, 2, 2.5, 1.8, 2.2, 11)];
    const copy = JSON.parse(JSON.stringify(src));
    const out = heikinAshi(src);
    expect(src).toEqual(copy);
    expect(out.map((b) => b.time)).toEqual([1, 2, 3]);
    expect(out.map((b) => b.volume)).toEqual([7, 9, 11]);
  });

  it('es incremental: añadir una vela no cambia las anteriores', () => {
    const a = [c(1, 1, 2, 0.5, 1.5), c(2, 1.5, 3, 1, 2)];
    const b = [...a, c(3, 2, 2.5, 1.8, 2.2)];
    expect(heikinAshi(b).slice(0, 2)).toEqual(heikinAshi(a));
  });
});

describe('displayBars', () => {
  const src = [c(1, 1, 2, 0.5, 1.5), c(2, 1.5, 3, 1, 2)];
  it('velas y demás tipos devuelven las barras originales', () => {
    for (const t of CHART_TYPES.filter((x) => x !== 'heikin')) expect(displayBars(t, src)).toEqual(src);
  });
  it('heikin transforma', () => {
    expect(displayBars('heikin', src)).toEqual(heikinAshi(src));
  });
  it('serie vacía en todos los tipos', () => {
    for (const t of CHART_TYPES) expect(displayBars(t, [])).toEqual([]);
  });
});

describe('baselinePrice / isChartType', () => {
  it('usa el cierre de la primera barra cuando la ventana cubre todo el conjunto', () => {
    expect(baselinePrice([c(1, 1, 2, 0.5, 1.5), c(2, 1.5, 3, 1, 2)])).toBe(1.5);
    expect(baselinePrice([])).toBe(0);
  });
  it('ancla la base a la primera barra de la ventana final', () => {
    const bars = [c(1, 1, 2, 0.5, 10), c(2, 1, 2, 0.5, 20), c(3, 1, 2, 0.5, 30), c(4, 1, 2, 0.5, 40)];
    expect(baselinePrice(bars, 2)).toBe(30);
    expect(baselinePrice(bars, 4)).toBe(10);
    expect(baselinePrice(bars, 99)).toBe(10);
  });
  it('no cambia al anteponer histórico fuera de la ventana', () => {
    const bars = [c(3, 1, 2, 0.5, 30), c(4, 1, 2, 0.5, 40), c(5, 1, 2, 0.5, 50)];
    const older = [c(1, 1, 2, 0.5, 10), c(2, 1, 2, 0.5, 20)];
    expect(baselinePrice([...older, ...bars], 3)).toBe(baselinePrice(bars, 3));
  });
  it('valida tipos', () => {
    expect(isChartType('heikin')).toBe(true);
    expect(isChartType('renko')).toBe(false);
    expect(isChartType(undefined)).toBe(false);
  });
});

describe('priceScaleMargins', () => {
  it('reserva espacio inferior solo con volumen activo', () => {
    expect(priceScaleMargins(true)).toEqual({ top: 0.1, bottom: 0.25 });
    expect(priceScaleMargins(false)).toEqual({ top: 0.1, bottom: 0.1 });
  });
  it('el margen con volumen cubre el 20 % que ocupa el histograma', () => {
    // el histograma usa top: 0.8, es decir, el 20 % inferior
    expect(priceScaleMargins(true).bottom).toBeGreaterThanOrEqual(0.2);
  });
});
