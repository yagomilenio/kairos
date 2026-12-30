/**
 * Japón (JPX) con la clave de J-Quants de cada usuario: sus condiciones no dejan enseñar los datos a terceros.
 * El plan gratuito va con 12 semanas de retraso, da 2 años y admite 5 peticiones por minuto.
 */
import { tr } from './i18n';
import { getKey } from './keys';
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import { periodStart } from './alphavantage';
import type { Interval } from './binance';
import type { Candle } from './indicators';
import { stockParts } from './stockSymbol';
import { PermanentError } from './twelvedata';

export const JQUANTS_KEY_STORAGE = 'kairos:jquants:key';

export const jquantsNotice = (): string => tr('Datos de J-Quants con 12 semanas de retraso', 'J-Quants data, delayed 12 weeks');

const TTL_MS = 12 * 3_600_000;
/** La ventana del límite es de un minuto y los rechazos también cuentan: se espera el doble. */
const SHORT_TTL_MS = 2 * 60_000;
const ERROR_TTL_MS = 3_600_000;
const MAX_PAGES = 5;

const failures = new Map<string, { until: number; error: Error }>();
const pending = new Map<string, Promise<Candle[]>>();
const fetched = new Map<string, { at: number; rows: Candle[] }>();

export const jquantsKey = (): string => getKey(JQUANTS_KEY_STORAGE);

/** Solo Japón, y solo si el usuario ha guardado su clave. */
export const usesJQuants = (symbol: string): boolean => stockParts(symbol)?.country === 'Japan' && jquantsKey() !== '';

interface Bar {
  Date: string;
  AdjO: number | null;
  AdjH: number | null;
  AdjL: number | null;
  AdjC: number | null;
  AdjVo: number | null;
}

/** Precios ajustados por splits. Los días sin negociación llegan a null y se omiten. */
export function parseJQuantsBars(bars: Bar[]): Candle[] {
  return bars
    .filter((b) => b.AdjO !== null && b.AdjH !== null && b.AdjL !== null && b.AdjC !== null)
    .map((b) => ({
      time: Date.parse(`${b.Date}T00:00:00Z`),
      open: b.AdjO!,
      high: b.AdjH!,
      low: b.AdjL!,
      close: b.AdjC!,
      volume: b.AdjVo ?? 0,
    }))
    .sort((a, z) => a.time - z.time);
}

/** Semanas y meses salen de las diarias: no gastan peticiones. */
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
  if (status === 429) return new Error(tr('J-Quants admite 5 peticiones por minuto. Se reintentará en unos minutos', 'J-Quants allows 5 requests per minute. It will retry in a few minutes'));
  if (status === 400 || status === 403) return new PermanentError(tr('J-Quants rechaza la consulta: revisa tu clave y tu plan', 'J-Quants rejected the request: check your key and plan'));
  return new Error(`J-Quants ${status}`);
}

async function download(ticker: string, key: string): Promise<Candle[]> {
  const bars: Bar[] = [];
  let next: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const p = new URLSearchParams({ code: ticker, apikey: key, ...(next && { pagination_key: next }) });
    const res = await apiFetch(`${relayUrl('jquants')}/equities/bars/daily?${p.toString()}`, { signal: timeoutSignal(20_000) });
    if (!res.ok) throw statusError(res.status);
    const body = (await res.json().catch(() => null)) as { data?: Bar[]; pagination_key?: string } | null;
    if (!Array.isArray(body?.data)) throw new Error(tr('Respuesta no válida de J-Quants', 'Invalid response from J-Quants'));
    bars.push(...body.data);
    next = body.pagination_key;
    if (!next) break;
  }
  const rows = parseJQuantsBars(bars);
  if (rows.length === 0) throw new PermanentError(tr('J-Quants no tiene datos de este valor', 'J-Quants has no data for this symbol'));
  return rows;
}

const cacheId = (ticker: string): string => `kairos:jquants:cache:${ticker}`;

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
  const id = cacheId(ticker);
  const hit = readCache(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows;
  const key = jquantsKey();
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
          if (!(e instanceof TypeError)) failures.set(failKey, { until: Date.now() + (e instanceof PermanentError ? ERROR_TTL_MS : SHORT_TTL_MS), error: e });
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

export async function fetchJQuantsCandles(symbol: string, interval: Interval, limit = 1000): Promise<Candle[]> {
  const parts = stockParts(symbol);
  if (!parts || !['1d', '1w', '1M'].includes(interval)) throw new Error(tr(`J-Quants no ofrece velas de ${interval} para ${symbol}`, `J-Quants has no ${interval} candles for ${symbol}`));
  return group(await daily(parts.ticker), interval).slice(-limit);
}
