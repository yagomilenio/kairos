/** Nueva Zelanda (NZX) con la clave gratuita de NZXplorer: solo cierres diarios y 5 empresas al día. */
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import type { Interval } from './binance';
import { tr } from './i18n';
import type { Candle } from './indicators';
import { getKey } from './keys';
import { lastNzxSessionDay } from './marketCalendar';
import { stockParts } from './stockSymbol';

export const NZX_KEY_STORAGE = 'kairos:nzxplorer:key';
export const NZX_INTERVALS: readonly Interval[] = ['1d'];

const TTL_MS = 6 * 3_600_000;
const cache = new Map<string, { at: number; rows: Candle[] }>();
const pending = new Map<string, Promise<Candle[]>>();
/** Tras un error no se vuelve a preguntar enseguida: cada intento puede gastar cupo. */
const failures = new Map<string, { until: number; error: unknown }>();

export const nzxKey = (): string => getKey(NZX_KEY_STORAGE);

/** Solo Nueva Zelanda, y solo si el usuario ha guardado esta clave. */
export const usesNzx = (symbol: string): boolean => stockParts(symbol)?.country === 'New Zealand' && nzxKey() !== '';

const cacheId = (ticker: string): string => `kairos:nzxplorer:cache:${ticker}`;

function readCache(id: string): { at: number; rows: Candle[] } | null {
  const memory = cache.get(id);
  if (memory) return memory;
  try {
    return JSON.parse(localStorage.getItem(id) ?? 'null');
  } catch {
    return null;
  }
}

/** Cierres caducados o anteriores a la última sesión: se enseñan, pero no disparan alertas. */
export function nzxStale(symbol: string, now = Date.now()): boolean {
  const parts = stockParts(symbol);
  if (!parts || !usesNzx(symbol)) return false;
  const hit = readCache(cacheId(parts.ticker));
  return !hit || now - hit.at >= TTL_MS || (hit.rows.at(-1)?.time ?? 0) < lastNzxSessionDay(now);
}

export function parseNzxPrices(body: unknown): Candle[] {
  const b = (body ?? {}) as { data?: { prices?: unknown }; prices?: unknown };
  const prices = b.data?.prices ?? b.prices;
  if (!Array.isArray(prices)) throw new Error(tr('Respuesta no válida de NZXplorer', 'Invalid response from NZXplorer'));
  const rows = (prices as Record<string, unknown>[])
    .map((p) => ({
      time: Date.parse(`${String(p.date)}T00:00:00Z`),
      open: Number(p.open),
      high: Number(p.high),
      low: Number(p.low),
      close: Number(p.close),
      volume: Number(p.volume ?? 0),
    }))
    .filter((c) => Number.isFinite(c.time) && c.close > 0)
    .sort((a, z) => a.time - z.time);
  if (rows.length === 0) throw new Error(tr('NZXplorer no tiene precios recientes de este valor', 'NZXplorer has no recent prices for this symbol'));
  return rows;
}

function statusError(status: number): Error {
  if (status === 401 || status === 403) return new Error(tr('Clave de NZXplorer no válida', 'Invalid NZXplorer key'));
  if (status === 429) return new Error(tr('Has agotado las consultas de hoy de NZXplorer. Vuelve a intentarlo mañana', 'You have used up today\'s NZXplorer requests. Try again tomorrow'));
  return new Error(`NZXplorer ${status}`);
}

async function download(id: string, ticker: string): Promise<Candle[]> {
  const from = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const p = new URLSearchParams({ from });
  const res = await apiFetch(`${relayUrl('nzxplorer')}/prices/${ticker}?${p.toString()}`, { headers: { 'X-API-Key': nzxKey() }, signal: timeoutSignal(20_000) });
  if (!res.ok) throw statusError(res.status);
  const rows = parseNzxPrices(await res.json());
  const entry = { at: Date.now(), rows };
  cache.set(id, entry);
  try {
    localStorage.setItem(id, JSON.stringify(entry));
  } catch {
    // sin caché persistente solo se gasta más cupo
  }
  return rows;
}

export async function fetchNzxCandles(symbol: string, interval: Interval, limit = 1000): Promise<Candle[]> {
  const parts = stockParts(symbol);
  if (!parts || !NZX_INTERVALS.includes(interval)) throw new Error(tr(`NZXplorer no ofrece velas de ${interval} para ${symbol}`, `NZXplorer has no ${interval} candles for ${symbol}`));
  const id = cacheId(parts.ticker);
  const hit = readCache(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows.slice(-limit);
  const failKey = `${nzxKey()}|${id}`;
  const failure = failures.get(failKey);
  if (failure && Date.now() < failure.until) {
    if (hit) return hit.rows.slice(-limit);
    throw failure.error;
  }
  let job = pending.get(id);
  if (!job) {
    job = download(id, parts.ticker)
      .catch((error: unknown) => {
        // sin red no se ha gastado cupo
        if (!(error instanceof TypeError)) failures.set(failKey, { until: Date.now() + 3_600_000, error });
        throw error;
      })
      .finally(() => pending.delete(id));
    pending.set(id, job);
  }
  try {
    return (await job).slice(-limit);
  } catch (e) {
    // mejor un cierre antiguo que nada
    if (hit) return hit.rows.slice(-limit);
    throw e;
  }
}
