/**
 * Acciones de la UE y Reino Unido con la clave de Sparcero del usuario: identificadas por ISIN y con 15 minutos de retraso.
 * https://mifid.sparcero.com/llm.txt
 */
import { tr } from './i18n';
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import type { Interval } from './binance';
import type { Candle } from './indicators';
import { getKey } from './keys';
import { SPARCERO_VENUES, stockParts } from './stockSymbol';
import { PermanentError } from './twelvedata';

export const SPARCERO_KEY_STORAGE = 'kairos:sparcero:key';
export const SPARCERO_ATTRIBUTION = 'Data by Sparcero';
export const SPARCERO_INTERVALS: readonly Interval[] = ['1m', '5m', '15m', '30m', '1h', '1d', '1w', '1M', '1y'];

/** Periodo que se pide en cada temporalidad intradía: en la documentación y en días para los tramos antiguos. */
const INTRADAY: Partial<Record<Interval, { range: string; days: number }>> = {
  '1m': { range: '5d', days: 7 },
  '5m': { range: '2w', days: 14 },
  '15m': { range: '1m', days: 30 },
  '30m': { range: '2m', days: 60 },
  '1h': { range: '6m', days: 180 },
};

const DAY_MS = 86_400_000;

export const sparceroKey = (): string => getKey(SPARCERO_KEY_STORAGE);

export const isSparceroSymbol = (symbol: string): boolean => Object.hasOwn(SPARCERO_VENUES, symbol.split(':')[0]) && stockParts(symbol) !== null;

/** Se puede consultar: es un valor de Sparcero y el usuario tiene su clave. */
export const usesSparcero = (symbol: string): boolean => isSparceroSymbol(symbol) && sparceroKey() !== '';

interface Series {
  candles?: number[][];
}

export function parseSparceroCandles(body: unknown): Candle[] {
  const series = (body as { series?: Series[] } | null)?.series;
  if (!Array.isArray(series)) throw new Error(tr('Respuesta no válida de Sparcero', 'Invalid response from Sparcero'));
  // hay una serie por divisa y no se pueden mezclar: se usa la que tiene más velas
  const main = series.reduce<number[][]>((best, s) => ((s.candles?.length ?? 0) > best.length ? s.candles! : best), []);
  return main.map(([time, open, high, low, close, volume]) => ({ time: time * 1000, open, high, low, close, volume }));
}

function bucket(time: number, interval: '1w' | '1M' | '1y'): number {
  const d = new Date(time);
  if (interval === '1y') return Date.UTC(d.getUTCFullYear(), 0, 1);
  if (interval === '1M') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  // las semanas empiezan en lunes
  return time - ((d.getUTCDay() + 6) % 7) * DAY_MS;
}

function group(days: Candle[], interval: '1w' | '1M' | '1y'): Candle[] {
  const out: Candle[] = [];
  for (const c of days) {
    const time = bucket(c.time, interval);
    const last = out[out.length - 1];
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

function httpError(status: number): Error {
  if (status === 401) return new PermanentError(tr('Clave de Sparcero no válida', 'Invalid Sparcero key'));
  if (status === 403) return new PermanentError(tr('Tu plan de Sparcero no incluye estos datos', 'Your Sparcero plan does not include this data'));
  if (status === 429) return new Error(tr('Has agotado el cupo de hoy de Sparcero. Vuelve a intentarlo mañana', 'You have used up today\'s Sparcero quota. Try again tomorrow'));
  return new Error(`Sparcero ${status}`);
}

/** Consulta por el relé. null si no hay datos (404). */
export async function sparceroGet(path: 'candles' | 'last-prices-pc', params: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
  const key = sparceroKey();
  if (!key) throw new PermanentError(tr('Falta la clave de Sparcero', 'Missing Sparcero key'));
  const p = new URLSearchParams(params);
  const res = await apiFetch(`${relayUrl('sparcero')}/cgi/${path}/?${p.toString()}`, { headers: { 'X-Api-Key': key }, signal: timeoutSignal(20_000, signal) });
  if (res.status === 404) return null;
  if (!res.ok) throw httpError(res.status);
  return res.json();
}

interface LastPrice {
  p?: number;
  t?: number;
  pcp?: number;
}

export async function fetchSparceroQuote(symbol: string, signal?: AbortSignal): Promise<{ price: number; changePct: number; time: number }> {
  const parts = stockParts(symbol);
  if (!parts || !isSparceroSymbol(symbol)) throw new Error(`${tr('Símbolo de acción no válido', 'Invalid stock symbol')}: ${symbol}`);
  const body = (await sparceroGet('last-prices-pc', { pairs: `${parts.exchange}:${parts.ticker}` }, signal)) as Record<string, Record<string, Record<string, LastPrice>>> | null;
  // si cotiza en varias divisas, la de la operación más reciente
  const prices = Object.values(body?.[parts.ticker]?.[parts.exchange!] ?? {});
  const last = prices.sort((a, b) => (b.t ?? 0) - (a.t ?? 0))[0];
  if (!last?.p || !last.t || !last.pcp) throw new Error(tr('Sparcero no tiene datos de este valor', 'Sparcero has no data for this symbol'));
  return { price: last.p, changePct: (last.p / last.pcp - 1) * 100, time: last.t * 1000 };
}

/** `before` (ms) pide el tramo anterior a esa vela. */
export async function fetchSparceroCandles(symbol: string, interval: Interval, limit: number, before?: number, signal?: AbortSignal): Promise<Candle[]> {
  const parts = stockParts(symbol);
  if (!parts || !isSparceroSymbol(symbol)) throw new Error(`${tr('Símbolo de acción no válido', 'Invalid stock symbol')}: ${symbol}`);
  const intraday = INTRADAY[interval];
  if (!intraday && !SPARCERO_INTERVALS.includes(interval)) throw new Error(tr('Sparcero no ofrece esta temporalidad', 'Sparcero does not offer this interval'));
  // las diarias se piden sin periodo y no se paginan
  if (before !== undefined && !intraday) return [];
  const params: Record<string, string> = { isin: parts.ticker, operatingVenue: parts.exchange!, interval: intraday ? interval : '1d' };
  if (intraday) {
    if (before === undefined) params.range = intraday.range;
    else {
      params.from = new Date(before - intraday.days * DAY_MS).toISOString().slice(0, 10);
      params.to = new Date(before).toISOString().slice(0, 10);
    }
  }
  const body = await sparceroGet('candles', params, signal);
  if (body === null) {
    if (before !== undefined) return [];
    throw new Error(tr('Sparcero no tiene datos de este valor', 'Sparcero has no data for this symbol'));
  }
  let rows = parseSparceroCandles(body);
  if (before !== undefined) rows = rows.filter((c) => c.time < before);
  if (interval === '1w' || interval === '1M' || interval === '1y') rows = group(rows, interval);
  return rows.slice(-limit);
}
