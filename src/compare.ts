import type { Candle } from './indicators';

export interface ComparePoint {
  /** ms del open, igual que Candle.time */
  time: number;
  value: number;
}

/**
 * Cierres de `other` reescalados para que valgan lo mismo que los de `main` en la primera vela que
 * tienen en común. Solo se devuelven los instantes que también existen en `main`, para que la línea
 * no amplíe el eje de tiempo. Devuelve [] si no hay ninguna vela en común o si el cierre de
 * referencia de `other` no es positivo (no se puede reescalar).
 *
 * Con `anchorTime`, la referencia es esa vela (si existe en ambas series) en lugar de la primera común.
 * Así, cargar velas más antiguas de `other` no cambia el factor ni mueve la línea ya dibujada.
 */
export function rebaseToMain(
  main: readonly Candle[],
  other: readonly Candle[],
  anchorTime?: number,
): ComparePoint[] {
  const mainByTime = new Map<number, Candle>();
  for (const m of main) mainByTime.set(m.time, m);

  const common = other.filter((o) => mainByTime.has(o.time));
  const first = (anchorTime !== undefined ? common.find((o) => o.time === anchorTime) : undefined) ?? common[0];
  if (!first || !(first.close > 0)) return [];

  const factor = (mainByTime.get(first.time) as Candle).close / first.close;
  return common.map((o) => ({ time: o.time, value: o.close * factor }));
}

/** Cambio porcentual de cierre entre la primera y la última vela de `bars`, o null si no se puede calcular. */
export function percentChange(bars: readonly Candle[]): number | null {
  const first = bars[0];
  const last = bars[bars.length - 1];
  if (!first || !last || !(first.close > 0)) return null;
  return ((last.close - first.close) / first.close) * 100;
}
