import { describe, expect, it } from 'vitest';
import type { Candle } from './indicators';
import { avgVolume, beta, distancePct, extremes, gapPct, logReturns, performance, volatility, ytdPerformance } from './marketStats';

const DAY = 86_400_000;
const day = (i: number, close: number, o: Partial<Candle> = {}): Candle => ({
  time: Date.UTC(2026, 0, 1) + i * DAY,
  open: close,
  high: close,
  low: close,
  close,
  volume: 10,
  ...o,
});
const series = (closes: number[], start = 0) => closes.map((c, i) => day(start + i, c));

describe('performance', () => {
  it('compara el último cierre con el de hace N velas', () => {
    expect(performance(series([100, 110, 121]), 1)).toBeCloseTo(10, 10);
    expect(performance(series([100, 110, 121]), 2)).toBeCloseTo(21, 10);
  });
  it('devuelve null sin histórico suficiente o con referencia 0', () => {
    expect(performance(series([100, 110]), 2)).toBeNull();
    expect(performance(series([0, 10]), 1)).toBeNull();
  });
});

describe('ytdPerformance', () => {
  it('usa el último cierre del año anterior', () => {
    const dec31 = day(-1, 100); // 31-dic-2025
    const c = [dec31, day(0, 105), day(1, 120)];
    expect(ytdPerformance(c)).toBeCloseTo(20, 10);
  });
  it('es null si no hay ninguna vela del año anterior', () => {
    expect(ytdPerformance(series([100, 110]))).toBeNull();
  });
  it('es null sin velas', () => {
    expect(ytdPerformance([])).toBeNull();
  });
});

describe('volatility', () => {
  it('precio constante da 0', () => {
    expect(volatility(series(new Array(40).fill(50)), 30)).toBe(0);
  });
  it('coincide con la fórmula a mano: ±1% alterno', () => {
    const closes = [100];
    for (let i = 1; i <= 30; i++) closes.push(closes[i - 1] * (i % 2 ? 1.01 : 1 / 1.01));
    const r = logReturns(closes);
    const mean = r.reduce((a, b) => a + b, 0) / r.length;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1));
    expect(volatility(series(closes), 30)).toBeCloseTo(sd * Math.sqrt(365) * 100, 10);
  });
  it('null con pocas velas', () => {
    expect(volatility(series([1, 2, 3]), 30)).toBeNull();
  });
});

describe('beta', () => {
  const base = Array.from({ length: 120 }, (_, i) => 100 * Math.exp(0.01 * Math.sin(i) * 3 + 0.001 * i));
  it('un activo idéntico a la referencia tiene beta 1', () => {
    expect(beta(series(base), series(base), 90)).toBeCloseTo(1, 10);
  });
  it('un activo con retornos logarítmicos dobles tiene beta 2', () => {
    const doubled = [100];
    for (let i = 1; i < base.length; i++) doubled.push(doubled[i - 1] * (base[i] / base[i - 1]) ** 2);
    expect(beta(series(doubled), series(base), 90)).toBeCloseTo(2, 8);
  });
  it('alinea por tiempo: ignora velas que la referencia no tiene', () => {
    const ref = series(base).filter((_, i) => i % 7 !== 3);
    expect(beta(series(base), ref, 90)).toBeCloseTo(1, 10);
  });
  it('null con referencia plana o pocas velas comunes', () => {
    expect(beta(series(base), series(new Array(120).fill(100)), 90)).toBeNull();
    expect(beta(series(base.slice(0, 50)), series(base), 90)).toBeNull();
  });
});

describe('extremes / distancePct / gapPct / avgVolume', () => {
  const c = [day(0, 10, { high: 12, low: 9 }), day(1, 11, { high: 15, low: 10 }), day(2, 12, { high: 13, low: 8 })];
  it('máximo y mínimo de la ventana por high/low', () => {
    expect(extremes(c)).toEqual({ high: 15, low: 8 });
    expect(extremes(c, 2)).toEqual({ high: 15, low: 8 });
    expect(extremes(c, 1)).toEqual({ high: 13, low: 8 });
  });
  it('null si se pide más ventana que velas', () => {
    expect(extremes(c, 5)).toBeNull();
    expect(extremes([])).toBeNull();
  });
  it('distancia al nivel en %', () => {
    expect(distancePct(90, 100)).toBeCloseTo(-10, 10);
    expect(distancePct(90, 0)).toBeNull();
  });
  it('gap = apertura actual frente al cierre previo', () => {
    expect(gapPct([day(0, 100), day(1, 105, { open: 102 })])).toBeCloseTo(2, 10);
    expect(gapPct([day(0, 100)])).toBeNull();
  });
  it('volumen medio de las últimas N velas', () => {
    const v = [day(0, 1, { volume: 5 }), day(1, 1, { volume: 10 }), day(2, 1, { volume: 20 })];
    expect(avgVolume(v, 2)).toBe(15);
    expect(avgVolume(v, 4)).toBeNull();
  });
});
