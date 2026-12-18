import { describe, expect, it } from 'vitest';
import type { Candle } from './indicators';
import {
  cycleSpeed,
  exitReplay,
  pushLive,
  REPLAY_SPEEDS,
  setCut,
  startReplay,
  stepReplay,
  tickMs,
  togglePlay,
  visibleBars,
} from './replay';

const bars = (n: number): Candle[] =>
  Array.from({ length: n }, (_, i) => ({ time: i * 60000, open: i, high: i, low: i, close: i, volume: 1 }));

describe('replay', () => {
  it('necesita al menos 2 barras', () => {
    expect(startReplay(bars(1), 0).active).toBe(false);
  });

  it('el corte nunca deja la última barra como inicio', () => {
    expect(startReplay(bars(10), 99).cut).toBe(8);
    expect(startReplay(bars(10), -5).cut).toBe(0);
  });

  it('muestra full[0..cut] y en vivo cuando está inactivo', () => {
    const live = bars(10);
    const s = startReplay(live, 3);
    expect(visibleBars(s, live)).toHaveLength(4);
    expect(visibleBars(exitReplay(), live)).toBe(live);
  });

  it('avanza, retrocede y se queda dentro de límites', () => {
    let s = startReplay(bars(5), 1);
    s = stepReplay(s, 2);
    expect(s.cut).toBe(3);
    s = stepReplay(s, 10);
    expect(s.cut).toBe(4);
    s = stepReplay(s, -100);
    expect(s.cut).toBe(0);
  });

  it('se pausa al llegar a la última barra y no arranca desde el final', () => {
    let s = togglePlay(startReplay(bars(4), 1));
    expect(s.playing).toBe(true);
    s = stepReplay(s, 1);
    expect(s.playing).toBe(true);
    s = stepReplay(s, 1);
    expect(s.cut).toBe(3);
    expect(s.playing).toBe(false);
    expect(togglePlay(s).playing).toBe(false);
  });

  it('las velocidades dan 1000/v ms y rotan', () => {
    let s = startReplay(bars(5), 1);
    expect(tickMs(s)).toBe(1000 / REPLAY_SPEEDS[1]);
    for (let i = 0; i < REPLAY_SPEEDS.length; i++) s = cycleSpeed(s);
    expect(s.speedIdx).toBe(1);
    s = { ...s, speedIdx: 4 };
    expect(tickMs(s)).toBe(100);
  });

  it('las velas en vivo se acumulan sin mover el corte', () => {
    let s = startReplay(bars(5), 2);
    s = pushLive(s, { time: 5 * 60000, open: 1, high: 1, low: 1, close: 1, volume: 1 });
    expect(s.full).toHaveLength(6);
    expect(s.cut).toBe(2);
    s = pushLive(s, { time: 5 * 60000, open: 1, high: 2, low: 1, close: 2, volume: 2 });
    expect(s.full).toHaveLength(6);
    expect(s.full[5].close).toBe(2);
  });

  it('setCut respeta límites', () => {
    expect(setCut(startReplay(bars(5), 0), 100).cut).toBe(3);
  });
});
