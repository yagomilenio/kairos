import type { Candle } from './indicators';

/**
 * Estadísticas de mercado calculadas sobre velas DIARIAS (puras, sin red).
 * Cripto cotiza 7 días a la semana: N velas diarias = N días naturales.
 * La última vela se toma como "actual" (puede estar aún abierta).
 * Todas devuelven null si no hay datos suficientes.
 */

export const PERF_PERIODS = {
  perf1d: 1,
  perf5d: 5,
  perf1w: 7,
  perf1m: 30,
  perf3m: 90,
  perf6m: 180,
  perf1y: 365,
  perf3y: 1095,
  perf5y: 1825,
  perf10y: 3650,
} as const;
export type PerfKey = keyof typeof PERF_PERIODS;

export const TRADING_DAYS_YEAR = 365;

const fin = (v: number) => Number.isFinite(v);

/** Variación porcentual del último cierre frente al de hace `days` velas. */
export function performance(candles: readonly Candle[], days: number): number | null {
  const n = candles.length;
  if (days < 1 || n < days + 1) return null;
  const ref = candles[n - 1 - days].close;
  const cur = candles[n - 1].close;
  if (!(ref > 0) || !fin(cur)) return null;
  return (cur / ref - 1) * 100;
}

/**
 * Rendimiento en lo que va de año (UTC): último cierre frente al último cierre
 * del año anterior. Null si el histórico no llega al año anterior.
 */
export function ytdPerformance(candles: readonly Candle[]): number | null {
  const n = candles.length;
  if (n === 0) return null;
  const year = new Date(candles[n - 1].time).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  let ref: Candle | undefined;
  for (let i = n - 1; i >= 0; i--) {
    if (candles[i].time < start) {
      ref = candles[i];
      break;
    }
  }
  if (!ref || !(ref.close > 0)) return null;
  return (candles[n - 1].close / ref.close - 1) * 100;
}

/** Rendimientos logarítmicos de una serie de cierres. */
export function logReturns(closes: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i] > 0 && closes[i - 1] > 0) out.push(Math.log(closes[i] / closes[i - 1]));
  }
  return out;
}

/**
 * Volatilidad histórica anualizada en %: desviación típica MUESTRAL de los
 * rendimientos logarítmicos de las últimas `period` variaciones, por raíz de 365.
 */
export function volatility(candles: readonly Candle[], period = 30): number | null {
  if (period < 2 || candles.length < period + 1) return null;
  const r = logReturns(candles.slice(-(period + 1)).map((c) => c.close));
  if (r.length < period) return null;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const v = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(v) * Math.sqrt(TRADING_DAYS_YEAR) * 100;
}

/**
 * Beta frente a un índice de referencia (BTC): cov(r_activo, r_ref) / var(r_ref)
 * sobre las últimas `period` velas comunes (alineadas por tiempo de apertura).
 * Null si hay menos de `period` velas comunes o la referencia no varía.
 */
export function beta(asset: readonly Candle[], reference: readonly Candle[], period = 90): number | null {
  const ref = new Map(reference.map((c) => [c.time, c.close]));
  const common = asset.filter((c) => ref.has(c.time));
  if (common.length < period + 1) return null;
  const win = common.slice(-(period + 1));
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 1; i < win.length; i++) {
    const a0 = win[i - 1].close;
    const a1 = win[i].close;
    const b0 = ref.get(win[i - 1].time) as number;
    const b1 = ref.get(win[i].time) as number;
    if (!(a0 > 0 && a1 > 0 && b0 > 0 && b1 > 0)) return null;
    a.push(Math.log(a1 / a0));
    b.push(Math.log(b1 / b0));
  }
  const n = a.length;
  const ma = a.reduce((x, y) => x + y, 0) / n;
  const mb = b.reduce((x, y) => x + y, 0) / n;
  let cov = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    cov += (a[i] - ma) * (b[i] - mb);
    varB += (b[i] - mb) ** 2;
  }
  if (!(varB > 0)) return null;
  return cov / varB;
}

export interface Extremes {
  high: number;
  low: number;
}

/** Máximo y mínimo (por high/low) de las últimas `days` velas. Con `days` omitido, de todas las recibidas. */
export function extremes(candles: readonly Candle[], days?: number): Extremes | null {
  const win = days === undefined ? candles : candles.slice(-days);
  if (win.length === 0 || (days !== undefined && candles.length < days)) return null;
  let high = -Infinity;
  let low = Infinity;
  for (const c of win) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
  }
  return fin(high) && fin(low) ? { high, low } : null;
}

/** Distancia porcentual del precio a un nivel: (precio / nivel - 1) * 100. */
export function distancePct(price: number, level: number): number | null {
  return fin(price) && level > 0 ? (price / level - 1) * 100 : null;
}

/** Gap de apertura: apertura de la última vela frente al cierre de la anterior, en %. */
export function gapPct(candles: readonly Candle[]): number | null {
  const n = candles.length;
  if (n < 2) return null;
  const prev = candles[n - 2].close;
  const open = candles[n - 1].open;
  return prev > 0 && fin(open) ? (open / prev - 1) * 100 : null;
}

/** Volumen medio de las `period` velas que terminan en la última. */
export function avgVolume(candles: readonly Candle[], period = 30): number | null {
  if (period < 1 || candles.length < period) return null;
  let s = 0;
  for (const c of candles.slice(-period)) s += c.volume;
  return fin(s) ? s / period : null;
}
