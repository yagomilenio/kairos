import { describe, expect, it } from 'vitest';
import { barsNeeded, evaluateBars, loadAlerts, newAlert, saveAlerts } from './alerts';

const MIN = 60_000;
const T = 1_000 * MIN;
const bar = (time: number, low: number, high: number) => ({ time, open: 100, high, low, close: 100, volume: 1 });
const both = () => [newAlert('BTCUSDT', 'above', 110, T, 'a'), newAlert('BTCUSDT', 'below', 90, T, 'b')];

describe('máximo y mínimo desde la última comprobación', () => {
  it('dispara un toque que ya no se ve en el último precio', () => {
    const r = evaluateBars(both(), 'BTCUSDT', [bar(T + MIN, 89, 111), bar(T + 2 * MIN, 99, 101)], T + 3 * MIN);
    expect(r.fired.map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('no cuenta una vela abierta antes de crear la alerta', () => {
    const r = evaluateBars(both(), 'BTCUSDT', [bar(T - 1, 80, 120)], T + MIN);
    expect(r.fired).toEqual([]);
    expect(r.alerts[0]).toMatchObject({ checkedAt: T + MIN, barsAt: T + MIN });
  });

  it('pide desde la última vela mirada, con tope', () => {
    expect(barsNeeded(both(), T + 5 * MIN)).toBe(6);
    expect(barsNeeded([{ ...both()[0]!, barsAt: T + 4 * MIN }], T + 5 * MIN)).toBe(2);
    expect(barsNeeded(both(), T + 5_000 * MIN)).toBe(1000);
    expect(barsNeeded([], T)).toBe(0);
  });

  it('conserva las marcas al guardar', () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    saveAlerts(store, 'BTCUSDT', [{ ...both()[0]!, checkedAt: 2, barsAt: 3 }]);
    expect(loadAlerts(store, 'BTCUSDT')[0]).toMatchObject({ checkedAt: 2, barsAt: 3 });
  });
});
