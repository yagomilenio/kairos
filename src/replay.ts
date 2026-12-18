import type { Candle } from './indicators';

/** Velocidades de reproducción en barras por segundo. */
export const REPLAY_SPEEDS = [0.5, 1, 2, 5, 10] as const;

export interface ReplayState {
  active: boolean;
  playing: boolean;
  /** Histórico completo congelado al entrar en replay. */
  full: Candle[];
  /** Índice de la última barra visible: se ve full[0..cut]. */
  cut: number;
  speedIdx: number;
}

export const idleReplay: ReplayState = { active: false, playing: false, full: [], cut: 0, speedIdx: 1 };

const clampCut = (full: Candle[], i: number) => Math.min(Math.max(Math.trunc(i), 0), Math.max(full.length - 2, 0));

/** Entra en replay cortando en la barra `cut`. Hacen falta al menos 2 barras. */
export function startReplay(full: Candle[], cut: number, speedIdx = 1): ReplayState {
  if (full.length < 2) return idleReplay;
  return { active: true, playing: false, full, cut: clampCut(full, cut), speedIdx };
}

export function exitReplay(): ReplayState {
  return idleReplay;
}

/** Barras visibles en este momento. */
export function visibleBars(s: ReplayState, live: Candle[]): Candle[] {
  return s.active ? s.full.slice(0, s.cut + 1) : live;
}

/** Avanza (+) o retrocede (-) `by` barras. Al llegar al final se pausa. */
export function stepReplay(s: ReplayState, by: number): ReplayState {
  if (!s.active) return s;
  const last = s.full.length - 1;
  const cut = Math.min(Math.max(s.cut + by, 0), last);
  return { ...s, cut, playing: s.playing && cut < last };
}

export function setCut(s: ReplayState, cut: number): ReplayState {
  if (!s.active) return s;
  return { ...s, cut: clampCut(s.full, cut) };
}

export function togglePlay(s: ReplayState): ReplayState {
  if (!s.active) return s;
  const atEnd = s.cut >= s.full.length - 1;
  return { ...s, playing: !s.playing && !atEnd };
}

export function cycleSpeed(s: ReplayState): ReplayState {
  return { ...s, speedIdx: (s.speedIdx + 1) % REPLAY_SPEEDS.length };
}

/** Milisegundos entre pasos a la velocidad actual. */
export function tickMs(s: ReplayState): number {
  return 1000 / REPLAY_SPEEDS[s.speedIdx];
}

/** Las velas en vivo se acumulan en `full` sin mover el corte. */
export function pushLive(s: ReplayState, candle: Candle): ReplayState {
  if (!s.active) return s;
  const full = s.full.slice();
  const last = full[full.length - 1];
  if (last && last.time === candle.time) full[full.length - 1] = candle;
  else if (!last || candle.time > last.time) full.push(candle);
  return { ...s, full };
}
