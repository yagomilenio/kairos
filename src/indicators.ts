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

/** Rango verdadero. La primera vela, sin cierre previo, usa high - low. */
export function trueRange(candles: Candle[]): number[] {
  return candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const pc = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  });
}

/** ATR con suavizado de Wilder, sembrado con la media de los TR de las velas 1..period. */
export function atr(candles: Candle[], period = 14): Series {
  const n = candles.length;
  const out: Series = new Array(n).fill(null);
  if (period < 1 || n <= period) return out;
  const tr = trueRange(candles);
  let prev = 0;
  for (let i = 1; i <= period; i++) prev += tr[i];
  prev /= period;
  out[period] = prev;
  for (let i = period + 1; i < n; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

/** SMA de una serie con nulls iniciales (los nulls no cuentan). */
function smaOfSeries(s: Series, period: number): Series {
  const out: Series = new Array(s.length).fill(null);
  const first = s.findIndex((v) => v !== null);
  if (first < 0) return out;
  const sm = sma(s.slice(first) as number[], period);
  for (let i = 0; i < sm.length; i++) out[first + i] = sm[i];
  return out;
}

export interface StochResult {
  k: Series;
  d: Series;
}

/** Estocástico lento: %K = SMA(%K bruto, smoothK), %D = SMA(%K, dPeriod). Rango plano -> 50. */
export function stochastic(candles: Candle[], kPeriod = 14, smoothK = 3, dPeriod = 3): StochResult {
  const n = candles.length;
  const raw: Series = new Array(n).fill(null);
  for (let i = kPeriod - 1; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let x = i - kPeriod + 1; x <= i; x++) {
      hh = Math.max(hh, candles[x].high);
      ll = Math.min(ll, candles[x].low);
    }
    raw[i] = hh === ll ? 50 : ((candles[i].close - ll) / (hh - ll)) * 100;
  }
  const k = smaOfSeries(raw, smoothK);
  return { k, d: smaOfSeries(k, dPeriod) };
}

/** CCI de Lambert: (TP - SMA(TP)) / (0.015 * desviación media). Desviación 0 -> 0. */
export function cci(candles: Candle[], period = 20): Series {
  const n = candles.length;
  const out: Series = new Array(n).fill(null);
  if (period < 1) return out;
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  const mean = sma(tp, period);
  for (let i = period - 1; i < n; i++) {
    const m = mean[i];
    if (m === null) continue;
    let dev = 0;
    for (let j = i - period + 1; j <= i; j++) dev += Math.abs(tp[j] - m);
    dev /= period;
    out[i] = dev === 0 ? 0 : (tp[i] - m) / (0.015 * dev);
  }
  return out;
}

/** Williams %R: de -100 a 0. Rango plano -> -50. */
export function williamsR(candles: Candle[], period = 14): Series {
  const n = candles.length;
  const out: Series = new Array(n).fill(null);
  for (let i = period - 1; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let x = i - period + 1; x <= i; x++) {
      hh = Math.max(hh, candles[x].high);
      ll = Math.min(ll, candles[x].low);
    }
    out[i] = hh === ll ? -50 : ((hh - candles[i].close) / (hh - ll)) * -100;
  }
  return out;
}

/** Momentum: close[i] - close[i - period]. */
export function momentum(values: number[], period = 10): Series {
  const out: Series = new Array(values.length).fill(null);
  for (let i = period; i < values.length; i++) out[i] = values[i] - values[i - period];
  return out;
}

export interface AdxResult {
  adx: Series;
  plusDi: Series;
  minusDi: Series;
}

/** ADX y DI de Wilder. El primer ADX aparece en el índice 2 * period - 1. */
export function adx(candles: Candle[], period = 14): AdxResult {
  const n = candles.length;
  const adxS: Series = new Array(n).fill(null);
  const plusDi: Series = new Array(n).fill(null);
  const minusDi: Series = new Array(n).fill(null);
  if (period < 1 || n < 2 * period) return { adx: adxS, plusDi, minusDi };
  const tr = trueRange(candles);
  let sTr = 0;
  let sP = 0;
  let sM = 0;
  const dxSeed: number[] = [];
  for (let i = 1; i < n; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    const p = up > down && up > 0 ? up : 0;
    const m = down > up && down > 0 ? down : 0;
    if (i <= period) {
      sTr += tr[i];
      sP += p;
      sM += m;
    } else {
      sTr = sTr - sTr / period + tr[i];
      sP = sP - sP / period + p;
      sM = sM - sM / period + m;
    }
    if (i < period) continue;
    const pd = sTr === 0 ? 0 : (100 * sP) / sTr;
    const md = sTr === 0 ? 0 : (100 * sM) / sTr;
    plusDi[i] = pd;
    minusDi[i] = md;
    const sum = pd + md;
    const dx = sum === 0 ? 0 : (100 * Math.abs(pd - md)) / sum;
    if (dxSeed.length < period) {
      dxSeed.push(dx);
      if (dxSeed.length === period) adxS[i] = dxSeed.reduce((a, b) => a + b, 0) / period;
    } else {
      adxS[i] = ((adxS[i - 1] as number) * (period - 1) + dx) / period;
    }
  }
  return { adx: adxS, plusDi, minusDi };
}

/** Último valor de una serie, o null si no hay o no es un número finito. */
export const lastOf = (s: Series): number | null => {
  const v = s.length > 0 ? s[s.length - 1] : null;
  return v !== null && v !== undefined && Number.isFinite(v) ? v : null;
};
