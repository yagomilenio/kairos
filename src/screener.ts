import { candleCloseTime, type Interval } from './binance';
import { bollinger, ema, macd, rsi, type Candle, type Series } from './indicators';

/**
 * Lógica pura del screener de la watchlist (sin red, sin React).
 *
 * AVISO: el "rating" es una heurística descriptiva que suma señales técnicas
 * sencillas. No es una recomendación de inversión ni una predicción.
 */

export const RSI_PERIOD = 14;
export const EMA_FAST = 20;
export const EMA_SLOW = 50;
export const RVOL_PERIOD = 20;
export const BOLL_PERIOD = 20;
export const BOLL_MULT = 2;

/** Velas que se piden por símbolo: de sobra para que EMA 50 y MACD converjan. */
export const SCREENER_LIMIT = 200;
/** Peticiones simultáneas máximas contra la API REST. */
export const SCREENER_CONCURRENCY = 4;

export type Trend = 'up' | 'down' | 'flat';
export type RatingLevel = 'strong_bull' | 'bull' | 'neutral' | 'bear' | 'strong_bear';

export interface RatingResult {
  /** Suma de señales, de -4 a +4. */
  score: number;
  level: RatingLevel;
}

export interface ScreenerMetrics {
  price: number | null;
  rsi: number | null;
  macdHist: number | null;
  emaFast: number | null;
  emaSlow: number | null;
  trend: Trend | null;
  rvol: number | null;
  percentB: number | null;
  rating: RatingResult | null;
}

const lastOf = (s: Series): number | null => {
  const v = s.length > 0 ? s[s.length - 1] : null;
  return v !== null && Number.isFinite(v) ? v : null;
};

/**
 * %B de Bollinger: (precio - inferior) / (superior - inferior).
 * Devuelve null si las bandas son planas (desviación 0, o ruido de coma flotante
 * relativo < 1e-12) para no dividir por cero ni devolver basura.
 */
export function percentB(price: number, upper: number, lower: number): number | null {
  const width = upper - lower;
  const mid = (upper + lower) / 2;
  if (!Number.isFinite(price) || !Number.isFinite(width) || !Number.isFinite(mid)) return null;
  if (width <= Math.abs(mid) * 1e-12) return null;
  return (price - lower) / width;
}

/**
 * Volumen relativo: volumen de la última vela / media de las `period` velas
 * anteriores (la última no entra en la media). Null con datos insuficientes
 * o si la media es 0.
 */
export function relativeVolume(volumes: number[], period = RVOL_PERIOD): number | null {
  if (period < 1 || volumes.length < period + 1) return null;
  const last = volumes[volumes.length - 1];
  let sum = 0;
  for (let i = volumes.length - 1 - period; i < volumes.length - 1; i++) sum += volumes[i];
  const avg = sum / period;
  if (!(avg > 0) || !Number.isFinite(last)) return null;
  return last / avg;
}

/** EMA rápida frente a lenta; diferencias relativas < 1e-9 cuentan como plano. */
export function trendOf(fast: number | null, slow: number | null): Trend | null {
  if (fast === null || slow === null) return null;
  const diff = fast - slow;
  if (Math.abs(diff) <= Math.abs(slow) * 1e-9) return 'flat';
  return diff > 0 ? 'up' : 'down';
}

/** Nivel del rating según la puntuación: >= 3 muy alcista, >= 1 alcista, <= -3 muy bajista, <= -1 bajista. */
export function levelOf(score: number): RatingLevel {
  return score >= 3 ? 'strong_bull' : score >= 1 ? 'bull' : score <= -3 ? 'strong_bear' : score <= -1 ? 'bear' : 'neutral';
}

/**
 * Rating agregado (heurística documentada, NO es una recomendación):
 *   tendencia (EMA20 vs EMA50): alcista +1 / bajista -1 / plana 0
 *   histograma MACD:            > 0 +1 / < 0 -1
 *   RSI:                        < 30 +1 (sobreventa) / > 70 -1 (sobrecompra)
 *   %B:                         < 0 +1 (bajo la banda) / > 1 -1 (sobre la banda)
 * Tendencia y MACD siguen el movimiento; RSI y %B lo moderan en los extremos.
 * Una señal sin datos suma 0; con menos de 3 señales disponibles no hay rating.
 * Nivel: >= 3 muy alcista, >= 1 alcista, <= -3 muy bajista, <= -1 bajista, resto neutral.
 * El RVOL se muestra pero no puntúa (no tiene dirección).
 */
export function rate(m: Pick<ScreenerMetrics, 'trend' | 'macdHist' | 'rsi' | 'percentB'>): RatingResult | null {
  const parts: (number | null)[] = [
    m.trend === null ? null : m.trend === 'up' ? 1 : m.trend === 'down' ? -1 : 0,
    m.macdHist === null ? null : m.macdHist > 0 ? 1 : m.macdHist < 0 ? -1 : 0,
    m.rsi === null ? null : m.rsi > 70 ? -1 : m.rsi < 30 ? 1 : 0,
    m.percentB === null ? null : m.percentB > 1 ? -1 : m.percentB < 0 ? 1 : 0,
  ];
  const known = parts.filter((p): p is number => p !== null);
  if (known.length < 3) return null;
  const score = known.reduce((a, b) => a + b, 0);
  return { score, level: levelOf(score) };
}

/** Calcula todas las métricas sobre velas ya cerradas y ordenadas por tiempo. */
export function analyze(candles: Candle[]): ScreenerMetrics {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);
  const lastClose = closes.length > 0 ? closes[closes.length - 1] : null;
  const price = lastClose !== null && Number.isFinite(lastClose) ? lastClose : null;

  const rsiV = lastOf(rsi(closes, RSI_PERIOD));
  const emaFast = lastOf(ema(closes, EMA_FAST));
  const emaSlow = lastOf(ema(closes, EMA_SLOW));

  let macdHist = lastOf(macd(closes, 12, 26, 9).hist);
  // Ruido de coma flotante (p. ej. tendencia lineal, histograma analítico 0) -> 0.
  if (macdHist !== null && price !== null && Math.abs(macdHist) <= Math.abs(price) * 1e-9) macdHist = 0;

  const b = bollinger(closes, BOLL_PERIOD, BOLL_MULT);
  const up = lastOf(b.upper);
  const lo = lastOf(b.lower);
  const pB = price !== null && up !== null && lo !== null ? percentB(price, up, lo) : null;

  const trend = trendOf(emaFast, emaSlow);
  const rvol = relativeVolume(volumes, RVOL_PERIOD);
  const rating = rate({ trend, macdHist, rsi: rsiV, percentB: pB });
  return { price, rsi: rsiV, macdHist, emaFast, emaSlow, trend, rvol, percentB: pB, rating };
}

/** Descarta la última vela si todavía no ha cerrado (su cierre es posterior a `now`). */
export function dropOpenCandle(candles: Candle[], interval: Interval, now: number): Candle[] {
  const last = candles[candles.length - 1];
  if (last && candleCloseTime(last.time, interval) > now) return candles.slice(0, -1);
  return candles;
}

/* ---------- filas y ordenación ---------- */

export type RowResult =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ok'; metrics: ScreenerMetrics };

export type ScreenerRow = { symbol: string } & RowResult;

export type SortKey = 'symbol' | 'price' | 'rsi' | 'macdHist' | 'trend' | 'rvol' | 'percentB' | 'rating';
export type SortDir = 'asc' | 'desc';

const TREND_ORDER: Record<Trend, number> = { up: 1, flat: 0, down: -1 };

export function sortValue(row: ScreenerRow, key: SortKey): number | string | null {
  if (key === 'symbol') return row.symbol;
  if (row.status !== 'ok') return null;
  const m = row.metrics;
  switch (key) {
    case 'price':
      return m.price;
    case 'rsi':
      return m.rsi;
    case 'macdHist':
      return m.macdHist;
    case 'trend':
      return m.trend === null ? null : TREND_ORDER[m.trend];
    case 'rvol':
      return m.rvol;
    case 'percentB':
      return m.percentB;
    case 'rating':
      return m.rating === null ? null : m.rating.score;
  }
}

/** Ordena sin mutar. Los valores ausentes (null, cargando, error) van siempre al final. */
export function sortRows(rows: readonly ScreenerRow[], key: SortKey, dir: SortDir): ScreenerRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === 'string' && typeof vb === 'string') return sign * va.localeCompare(vb);
    return sign * ((va as number) - (vb as number));
  });
}

/* ---------- concurrencia ---------- */

/**
 * Ejecuta `fn` sobre cada elemento con como mucho `limit` tareas a la vez.
 * Nunca rechaza: devuelve el resultado de cada tarea (en el orden de entrada).
 */
export async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      try {
        results[i] = { status: 'fulfilled', value: await fn(items[i], i) };
      } catch (reason) {
        results[i] = { status: 'rejected', reason };
      }
    }
  };
  const n = Math.max(1, Math.min(Math.floor(limit) || 1, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}
