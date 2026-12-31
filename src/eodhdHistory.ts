/**
 * Mercados con la clave de EODHD de cada usuario: solo cierres diarios, un año en el plan gratuito
 * y 20 consultas al día, así que la respuesta se guarda 12 horas.
 */
import { tr } from './i18n';
import { timeoutSignal } from './abort';
import { periodStart } from './alphavantage';
import { apiFetch, relayUrl } from './apiTransport';
import type { Interval } from './binance';
import { eodhdKey } from './eodhd';
import type { Candle } from './indicators';
import { stockParts } from './stockSymbol';
import { PermanentError } from './twelvedata';

const TTL_MS = 12 * 3_600_000;
const ERROR_TTL_MS = 3_600_000;
const YEAR_MS = 365 * 86_400_000;

const failures = new Map<string, { until: number; error: Error }>();
const pending = new Map<string, Promise<Candle[]>>();
const fetched = new Map<string, { at: number; rows: Candle[] }>();

/** Sufijo de EODHD de cada país. China tiene dos bolsas y se distinguen por el código. */
const SUFFIXES: Record<string, (ticker: string) => string> = {
  Switzerland: () => 'SW',
  Norway: () => 'OL',
  Australia: () => 'AU',
  Mexico: () => 'MX',
  China: (ticker) => (/^[569]/.test(ticker) ? 'SHG' : 'SHE'),
  'South Korea': () => 'KO',
  Taiwan: () => 'TW',
  Argentina: () => 'BA',
  Chile: () => 'SN',
  Peru: () => 'LIM',
};

export const usesEodhdHistory = (symbol: string): boolean => {
  const country = stockParts(symbol)?.country;
  return country !== undefined && Object.hasOwn(SUFFIXES, country) && eodhdKey() !== '';
};

interface Bar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  adjusted_close: number;
  volume: number;
}

/** EODHD solo ajusta el cierre: la misma proporción se aplica al resto de la vela. */
export function parseEodhdBars(bars: Bar[]): Candle[] {
  return bars
    .filter((b) => b.close > 0 && b.adjusted_close > 0)
    .map((b) => {
      const factor = b.adjusted_close / b.close;
      return {
        time: Date.parse(`${b.date}T00:00:00Z`),
        open: b.open * factor,
        high: b.high * factor,
        low: b.low * factor,
        close: b.adjusted_close,
        volume: b.volume ?? 0,
      };
    })
    .sort((a, z) => a.time - z.time);
}

function group(rows: Candle[], interval: Interval): Candle[] {
  if (interval === '1d') return rows;
  const out: Candle[] = [];
  for (const c of rows) {
    const time = periodStart(c.time, interval);
    const last = out.at(-1);
    if (last?.time !== time) out.push({ ...c, time });
    else {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    }
  }
  return out;
}

function statusError(status: number): Error {
  if (status === 402 || status === 429) return new PermanentError(tr('Cupo diario de EODHD agotado: vuelve mañana', 'EODHD daily quota used up: try again tomorrow'));
  if (status === 401 || status === 403) return new PermanentError(tr('EODHD rechaza la consulta: revisa tu clave y tu plan', 'EODHD rejected the request: check your key and plan'));
  return new Error(`EODHD ${status}`);
}

async function download(ticker: string, key: string): Promise<Candle[]> {
  const p = new URLSearchParams({ from: new Date(Date.now() - YEAR_MS).toISOString().slice(0, 10), fmt: 'json', api_token: key });
  const res = await apiFetch(`${relayUrl('eodhd')}/eod/${encodeURIComponent(ticker)}?${p.toString()}`, { signal: timeoutSignal(20_000) });
  if (!res.ok) throw statusError(res.status);
  const body: unknown = await res.json().catch(() => null);
  if (!Array.isArray(body)) throw new Error(tr('Respuesta no válida de EODHD', 'Invalid response from EODHD'));
  const rows = parseEodhdBars(body as Bar[]);
  if (rows.length === 0) throw new PermanentError(tr('EODHD no tiene datos de este valor', 'EODHD has no data for this symbol'));
  return rows;
}

function readCache(id: string): { at: number; rows: Candle[] } | null {
  const memory = fetched.get(id);
  if (memory) return memory;
  try {
    return JSON.parse(localStorage.getItem(id) ?? 'null');
  } catch {
    return null;
  }
}

async function daily(ticker: string): Promise<Candle[]> {
  const id = `kairos:eodhd:history:${ticker}`;
  const hit = readCache(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows;
  const key = eodhdKey();
  const failKey = `${key}|${ticker}`;
  const failure = failures.get(failKey);
  if (failure && Date.now() < failure.until) {
    if (hit) return hit.rows;
    throw failure.error;
  }
  let job = pending.get(failKey);
  if (!job) {
    job = download(ticker, key)
      .then(
        (rows) => {
          failures.delete(failKey);
          const value = { at: Date.now(), rows };
          fetched.set(id, value);
          try {
            localStorage.setItem(id, JSON.stringify(value));
          } catch {
            // sin caché persistente solo se gasta más cupo
          }
          return rows;
        },
        (e: Error) => {
          // sin red no se ha gastado cupo
          if (!(e instanceof TypeError)) failures.set(failKey, { until: Date.now() + ERROR_TTL_MS, error: e });
          throw e;
        },
      )
      .finally(() => pending.delete(failKey));
    pending.set(failKey, job);
  }
  try {
    return await job;
  } catch (e) {
    if (hit) return hit.rows;
    throw e;
  }
}

export async function fetchEodhdCandles(symbol: string, interval: Interval, limit = 1000): Promise<Candle[]> {
  const parts = stockParts(symbol);
  if (!parts || !['1d', '1w', '1M'].includes(interval)) throw new Error(tr(`EODHD no ofrece velas de ${interval} para ${symbol}`, `EODHD has no ${interval} candles for ${symbol}`));
  // EODHD separa las series con guion (SQM-B) y el buscador, con punto (SQM.B)
  const ticker = parts.ticker.replaceAll('.', '-');
  return group(await daily(`${ticker}.${SUFFIXES[parts.country](ticker)}`), interval).slice(-limit);
}
