import { fetchKlines, MAX_KLINES, type Interval } from './binance';
import type { Candle } from './indicators';

export type BlockFetcher = (
  symbol: string,
  interval: Interval,
  limit: number,
  endTime?: number,
  signal?: AbortSignal,
) => Promise<Candle[]>;

/**
 * Velas diarias de los últimos `days` días, paginando hacia atrás en bloques de MAX_KLINES.
 * Se detiene al llegar a `days`, o antes si el par es más joven (un bloque corto o vacío
 * indica que no hay más histórico). Devuelve velas ascendentes por tiempo, sin duplicados.
 * Coste: ceil(days / 1000) peticiones por símbolo.
 */
export async function fetchDailyHistory(
  symbol: string,
  days: number,
  signal?: AbortSignal,
  fetchBlock: BlockFetcher = fetchKlines,
): Promise<Candle[]> {
  let all: Candle[] = [];
  let end: number | undefined;
  while (all.length < days) {
    const need = Math.min(days - all.length, MAX_KLINES);
    const block = await fetchBlock(symbol, '1d', need, end, signal);
    if (block.length === 0) break;
    const known = new Set(all.map((c) => c.time));
    all = [...block.filter((c) => !known.has(c.time)), ...all];
    end = block[0].time - 1;
    if (block.length < need) break;
  }
  return all.sort((a, b) => a.time - b.time);
}
