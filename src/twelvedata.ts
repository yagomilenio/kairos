import { tr } from './i18n';
/** Acciones de EE. UU. y de Toronto (TSX) con Twelve Data. La clave la pone cada usuario y solo se guarda en su navegador. */
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import { getKey } from './keys';
import type { Interval } from './binance';
import type { Candle } from './indicators';
import { limitKind, withLimit } from './rateLimit';
import { CA_STOCK_PREFIX, isStockSymbol, STOCK_PREFIX, stockParts, type StockMatch as BaseMatch } from './stockSymbol';

export const TWELVE_REST = relayUrl('twelvedata');
export const TWELVE_KEY_STORAGE = 'kairos:twelvedata:key';

/** Twelve Data no ofrece 12h. */
const TD_INTERVALS: Partial<Record<Interval, string>> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '30m': '30min',
  '1h': '1h',
  '2h': '2h',
  '4h': '4h',
  '1d': '1day',
  '1w': '1week',
  '1M': '1month',
};

export const isStockInterval = (interval: Interval): boolean => interval === '1y' || TD_INTERVALS[interval] !== undefined;

export interface StockMatch extends BaseMatch {
  exchange: string;
}

interface SearchRow {
  symbol: string;
  instrument_name: string;
  exchange: string;
  country: string;
  instrument_type?: string;
}

const KINDS: Record<string, StockMatch['kind']> = { ETF: 'ETF', 'Mutual Fund': 'Fondo' };

/**
 * EE. UU. y Toronto: el plan gratuito cubre EE. UU. y algunas bolsas más según la clave;
 * si la clave no cubre TSX, Twelve Data devuelve su error y se muestra tal cual.
 * De Canadá solo TSX, para no duplicar cada valor con su línea NEO.
 */
export function parseStockSearch(body: unknown): StockMatch[] {
  const data = (body as { data?: SearchRow[] } | null)?.data;
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: StockMatch[] = [];
  for (const r of data) {
    const prefix = r.country === 'Canada' && r.exchange === 'TSX' ? CA_STOCK_PREFIX : STOCK_PREFIX;
    const symbol = `${prefix}${r.symbol}`;
    if ((r.country !== 'United States' && prefix !== CA_STOCK_PREFIX) || !isStockSymbol(symbol) || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push({ symbol, ticker: r.symbol, name: r.instrument_name, exchange: r.exchange, kind: KINDS[r.instrument_type ?? ''] });
  }
  return out;
}

export async function searchStocks(query: string, signal?: AbortSignal): Promise<StockMatch[]> {
  const p = new URLSearchParams({ symbol: query, outputsize: '30' });
  const key = getKey(TWELVE_KEY_STORAGE);
  if (key) p.set('apikey', key);
  const res = await apiFetch(`${TWELVE_REST}/symbol_search?${p.toString()}`, { signal: timeoutSignal(20_000, signal) });
  if (!res.ok) throw new Error(`Twelve Data ${res.status}`);
  const body = (await res.json()) as { status?: string; message?: string } | null;
  if (body?.status === 'error') throw new Error(body.message ?? tr('Respuesta no válida de Twelve Data', 'Invalid response from Twelve Data'));
  return parseStockSearch(body);
}

/** Clave, plan o símbolo: repetir la misma consulta no lo arregla. */
export class PermanentError extends Error {}

interface Series {
  status?: string;
  code?: number;
  message?: string;
  values?: { datetime: string; open: string; high: string; low: string; close: string; volume?: string }[];
}

/** La API devuelve las velas de la más nueva a la más antigua, y los errores en el cuerpo. */
export function parseSeries(body: unknown): Candle[] {
  const s = (body ?? {}) as Series;
  if (s.status === 'error' || !Array.isArray(s.values)) {
    if (s.code === 401) throw new PermanentError(tr('Clave de Twelve Data no válida', 'Invalid Twelve Data key'));
    const Failure = [400, 403, 404].includes(s.code ?? 0) ? PermanentError : Error;
    throw new Failure(s.message ?? tr('Respuesta no válida de Twelve Data', 'Invalid response from Twelve Data'));
  }
  return s.values
    .map((v) => ({
      // Se pide en UTC: «2026-12-21 14:30:00» o solo la fecha en diario, semanal y mensual.
      time: Date.parse(v.datetime.includes(' ') ? `${v.datetime.replace(' ', 'T')}Z` : `${v.datetime}T00:00:00Z`),
      open: Number(v.open),
      high: Number(v.high),
      low: Number(v.low),
      close: Number(v.close),
      volume: Number(v.volume ?? 0),
    }))
    .reverse();
}

export function seriesUrl(symbol: string, interval: Interval, key: string, limit = 1000, endTime?: number): string {
  const tdInterval = TD_INTERVALS[interval];
  if (!tdInterval) throw new Error(tr(`Twelve Data no ofrece velas de ${interval}`, `Twelve Data has no ${interval} candles`));
  const parts = stockParts(symbol);
  if (!parts) throw new Error(tr(`Símbolo de acción no válido: ${symbol}`, `Invalid stock symbol: ${symbol}`));
  const p = new URLSearchParams({
    symbol: parts.ticker,
    country: parts.country,
    interval: tdInterval,
    outputsize: String(Math.min(Math.max(limit, 1), 5000)),
    timezone: 'UTC',
    apikey: key,
  });
  if (parts.exchange) p.set('exchange', parts.exchange);
  if (endTime !== undefined) p.set('end_date', new Date(endTime).toISOString().slice(0, 19).replace('T', ' '));
  return `${TWELVE_REST}/time_series?${p.toString()}`;
}

export async function fetchStockCandles(
  symbol: string,
  interval: Interval,
  key: string,
  limit = 1000,
  endTime?: number,
  signal?: AbortSignal,
): Promise<Candle[]> {
  if (!key) throw new Error(tr('Falta tu clave de Twelve Data', 'Your Twelve Data key is missing'));
  const url = seriesUrl(symbol, interval, key, limit, endTime);
  return withLimit<Candle[]>(
    key,
    async () => {
      // Las consultas van en cola: una colgada no puede retener a las demás.
      const res = await apiFetch(url, { signal: timeoutSignal(20_000, signal) });
      // El cuerpo de un 5xx puede ser HTML: se lanza antes de leerlo, con el texto que la carga reintenta.
      if (res.status >= 500) throw new Error(`Twelve Data ${res.status}`);
      const body = (await res.json()) as Series | null;
      if (res.status === 429 || body?.code === 429) return { limited: limitKind(body?.message) };
      const candles = parseSeries(body);
      // Sin velas en la primera carga no hay nada que enseñar; al paginar hacia atrás solo significa que no hay más.
      if (!candles.length && endTime === undefined) throw new PermanentError(tr('Twelve Data no tiene precios de este símbolo', 'Twelve Data has no prices for this symbol'));
      return { value: candles };
    },
    signal,
  );
}
