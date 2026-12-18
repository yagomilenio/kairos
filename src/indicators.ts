export interface Candle {
  time: number; // ms del open
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Series = (number | null)[];

export function sma(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period < 1) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** EMA sembrada con la SMA de los primeros `period` valores. */
export function ema(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += values[i];
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** RSI con suavizado de Wilder. */
export function rsi(values: number[], period = 14): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period < 1 || values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  const toRsi = (g: number, l: number) => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
  out[period] = toRsi(gain, loss);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + (d > 0 ? d : 0)) / period;
    loss = (loss * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = toRsi(gain, loss);
  }
  return out;
}

export interface MacdResult {
  macd: Series;
  signal: Series;
  hist: Series;
}

export function macd(values: number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult {
  const n = values.length;
  const f = ema(values, fast);
  const s = ema(values, slow);
  const line: Series = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const a = f[i];
    const b = s[i];
    if (a !== null && b !== null) line[i] = a - b;
  }
  const first = line.findIndex((v) => v !== null);
  const signal: Series = new Array(n).fill(null);
  const hist: Series = new Array(n).fill(null);
  if (first >= 0) {
    const sig = ema(line.slice(first) as number[], signalPeriod);
    for (let i = 0; i < sig.length; i++) {
      signal[first + i] = sig[i];
      const m = line[first + i];
      const g = sig[i];
      if (m !== null && g !== null) hist[first + i] = m - g;
    }
  }
  return { macd: line, signal, hist };
}

export interface BollingerResult {
  mid: Series;
  upper: Series;
  lower: Series;
}

/** Bandas de Bollinger con desviación típica poblacional. */
export function bollinger(values: number[], period = 20, mult = 2): BollingerResult {
  const n = values.length;
  const mid = sma(values, period);
  const upper: Series = new Array(n).fill(null);
  const lower: Series = new Array(n).fill(null);
  for (let i = period - 1; i < n; i++) {
    const m = mid[i];
    if (m === null) continue;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (values[j] - m) ** 2;
    const sd = Math.sqrt(v / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

export interface KdjResult {
  k: Series;
  d: Series;
  j: Series;
}

export function kdj(candles: Candle[], n = 9, m1 = 3, m2 = 3): KdjResult {
  const len = candles.length;
  const k: Series = new Array(len).fill(null);
  const d: Series = new Array(len).fill(null);
  const j: Series = new Array(len).fill(null);
  let kPrev = 50;
  let dPrev = 50;
  for (let i = n - 1; i < len; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let x = i - n + 1; x <= i; x++) {
      hh = Math.max(hh, candles[x].high);
      ll = Math.min(ll, candles[x].low);
    }
    const rsv = hh === ll ? 50 : ((candles[i].close - ll) / (hh - ll)) * 100;
    kPrev = ((m1 - 1) * kPrev + rsv) / m1;
    dPrev = ((m2 - 1) * dPrev + kPrev) / m2;
    k[i] = kPrev;
    d[i] = dPrev;
    j[i] = 3 * kPrev - 2 * dPrev;
  }
  return { k, d, j };
}
