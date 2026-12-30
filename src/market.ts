/** Elige la fuente de velas según el símbolo: Binance (cripto) o Twelve Data (acciones de EE. UU.). */
import { fetchKlines, fetchOlder, INTERVALS, openKlineStream, type Interval, type StreamHandle, type StreamOptions } from './binance';
import { ALPHA_INTERVALS, fetchAlphaCandles, usesAlpha } from './alphavantage';
import { apiCandles, usesApi } from './apiSource';
import { openYearStream, toYears, YEAR_SOURCE_MONTHS } from './yearly';
import type { Candle } from './indicators';
import { fetchJQuantsCandles, jquantsKey, usesJQuants } from './jquants';
import { eodhdKey } from './eodhd';
import { fetchEodhdCandles, usesEodhdHistory } from './eodhdHistory';
import { getKey } from './keys';
import { stockMarketOpen } from './quota';
import { oanorCandles, oanorIntervals, oanorKey, oanorNotice, oanorQuote, oanorQuoteOnly, usesOanor } from './oanor';
import { RateLimitError } from './rateLimit';
import { fetchSahmkQuote, sahmkNotice, usesSahmk } from './sahmk';
import { fetchIndianQuote, indianNotice, usesIndian } from './indianapi';
import { fetchSparceroCandles, isSparceroSymbol, SPARCERO_INTERVALS, sparceroKey } from './sparcero';
import { CA_STOCK_PREFIX, isStockSymbol } from './stockSymbol';
import { fetchStockCandles, isStockInterval, PermanentError, TWELVE_KEY_STORAGE } from './twelvedata';

export const STOCK_POLL_MS = 60_000;

/** Temporalidades que ofrece la fuente del símbolo. */
export const intervalsFor = (symbol: string): readonly Interval[] => {
  const oanor = oanorIntervals(symbol);
  if (oanor) return oanor;
  if (isSparceroSymbol(symbol)) return SPARCERO_INTERVALS;
  if (usesAlpha(symbol) || usesJQuants(symbol) || usesEodhdHistory(symbol)) return ALPHA_INTERVALS;
  // Por la API, Toronto solo tiene diario o superior.
  if (usesApi(symbol) && symbol.startsWith(CA_STOCK_PREFIX)) return ALPHA_INTERVALS;
  return isStockSymbol(symbol) ? INTERVALS.filter(isStockInterval) : INTERVALS;
};

/** La temporalidad pedida o, si la fuente no la tiene (12h en acciones), la diaria. */
export const fitInterval = (symbol: string, interval: Interval): Interval => (intervalsFor(symbol).includes(interval) ? interval : '1d');

/** La clave de Twelve Data del usuario, si la tiene. */
export function stockKey(): string {
  return getKey(TWELVE_KEY_STORAGE);
}

/** La clave del usuario que necesita este símbolo. */
const keyFor = (symbol: string): string => (usesJQuants(symbol) ? jquantsKey() : usesEodhdHistory(symbol) ? eodhdKey() : isSparceroSymbol(symbol) ? sparceroKey() : usesOanor(symbol) ? oanorKey() : stockKey());

function directCandles(symbol: string, interval: Interval, limit: number, signal?: AbortSignal): Promise<Candle[]> {
  if (isSparceroSymbol(symbol)) return fetchSparceroCandles(symbol, interval, limit, undefined, signal);
  // el adaptador de oanor ya construye las anuales
  if (oanorIntervals(symbol)) return oanorCandles(symbol, interval, limit);
  if (oanorQuoteOnly(symbol)) return oanorQuote(symbol).then((q) => Promise.reject(new PermanentError(oanorNotice(q))));
  // No hay velas anuales en las fuentes: se agrupan todos los meses y se recorta después.
  if (interval === '1y') return directCandles(symbol, '1M', YEAR_SOURCE_MONTHS, signal).then((rows) => toYears(rows).slice(-limit));
  if (usesAlpha(symbol)) return fetchAlphaCandles(symbol, interval, limit);
  // sin histórico: el aviso de la gráfica lleva el precio, que en la web no sale en otro sitio
  if (usesSahmk(symbol)) return fetchSahmkQuote(symbol).then((q) => Promise.reject(new PermanentError(sahmkNotice(q))));
  if (usesIndian(symbol)) return fetchIndianQuote(symbol, signal ?? new AbortController().signal).then((q) => Promise.reject(new PermanentError(indianNotice(q))));
  if (usesJQuants(symbol)) return fetchJQuantsCandles(symbol, interval, limit);
  if (usesEodhdHistory(symbol)) return fetchEodhdCandles(symbol, interval, limit);
  return isStockSymbol(symbol)
    ? fetchStockCandles(symbol, interval, stockKey(), limit, undefined, signal)
    : fetchKlines(symbol, interval, limit, undefined, signal);
}

export function fetchCandles(symbol: string, interval: Interval, limit = 1000, signal?: AbortSignal): Promise<Candle[]> {
  return usesApi(symbol) && !usesJQuants(symbol) ? apiCandles(symbol, interval, limit, undefined, signal) : directCandles(symbol, interval, limit, signal);
}

/** Espera antes de volver a pedir un tramo que falló. */
export const OLDER_RETRY_MS = 60_000;

const olderCache = new Map<string, Promise<Candle[]>>();

/**
 * Cada tramo antiguo se pide una sola vez, aunque la gráfica lo reclame en cada movimiento
 * (también si vino vacío: no hay más histórico). Un fallo se recuerda durante OLDER_RETRY_MS.
 */
export function fetchOlderCandles(symbol: string, interval: Interval, firstTime: number): Promise<Candle[]> {
  // Con otra clave de acciones se vuelve a intentar.
  const id = JSON.stringify([symbol, interval, firstTime, isStockSymbol(symbol) ? keyFor(symbol) : '']);
  // La primera carga de J-Quants ya trae todo el histórico del plan.
  if (usesJQuants(symbol)) return Promise.resolve([]);
  // la de EODHD, el año que da el plan gratuito
  if (usesEodhdHistory(symbol)) return Promise.resolve([]);
  let rows = olderCache.get(id);
  if (!rows) {
    rows = usesApi(symbol) ? apiCandles(symbol, interval, 1000, firstTime) : requestOlder(symbol, interval, firstTime);
    olderCache.set(id, rows);
    rows.catch(() => setTimeout(() => olderCache.delete(id), OLDER_RETRY_MS));
  }
  return rows;
}

function requestOlder(symbol: string, interval: Interval, firstTime: number): Promise<Candle[]> {
  if (oanorIntervals(symbol)) return oanorCandles(symbol, interval, 1000, firstTime);
  // La primera carga anual ya trae todos los meses disponibles.
  if (interval === '1y') return Promise.resolve([]);
  if (!isStockSymbol(symbol)) return fetchOlder(symbol, interval, firstTime);
  if (isSparceroSymbol(symbol)) return fetchSparceroCandles(symbol, interval, 1000, firstTime);
  // la primera carga de Alpha Vantage ya trae todo lo que da la clave gratuita
  if (usesAlpha(symbol) || usesSahmk(symbol) || usesIndian(symbol) || oanorQuoteOnly(symbol)) return Promise.resolve([]);
  // end_date es inclusivo: se descarta la vela que ya se tiene
  return fetchStockCandles(symbol, interval, stockKey(), 1000, firstTime).then((rows) => rows.filter((c) => c.time < firstTime));
}

/** Las acciones no tienen stream: se piden las últimas 500 velas (cubre los huecos) cada minuto, solo con la pestaña visible y la bolsa abierta. */
export function openCandleStream(symbol: string, interval: Interval, opts: StreamOptions): StreamHandle {
  if (!isStockSymbol(symbol)) return interval === '1y' ? openYearStream(symbol, opts) : openKlineStream(symbol, interval, opts);
  if (usesSahmk(symbol) || usesIndian(symbol) || oanorQuoteOnly(symbol)) {
    opts.onStatus?.('closed');
    return { close: () => {} };
  }
  const ac = new AbortController();
  // Con el límite por minuto la consulta queda en espera: no se apila otra encima.
  let busy = false;
  // Última consulta con datos. Sin ella (al abrir o tras un fallo) se pide aunque la bolsa esté cerrada.
  let lastOk: number | null = null;
  // Clave con la que hubo un fallo permanente: con otra se vuelve a probar.
  let rejected: string | true | null = null;
  const poll = () => {
    if (busy) return;
    const key = usesApi(symbol) || usesAlpha(symbol) || keyFor(symbol);
    if (!key) return opts.onStatus?.('closed');
    if (document.hidden) return;
    const now = Date.now();
    if (rejected === key && !stockMarketOpen(symbol, now)) return;
    // Tras una consulta en sesión se hace una más para recoger el cierre.
    if (lastOk !== null && !stockMarketOpen(symbol, now) && !stockMarketOpen(symbol, lastOk)) return;
    busy = true;
    fetchCandles(symbol, interval, 500, ac.signal)
      .then((rows) => {
        if (ac.signal.aborted) return;
        lastOk = rows.length > 0 ? now : null;
        rejected = null;
        for (const candle of rows) opts.onEvent({ candle, closed: false });
        // Sin velas no se anuncia «polling»: borraría el aviso y volvería la rueda.
        opts.onStatus?.(rows.length > 0 ? 'polling' : 'reconnecting');
      })
      .catch((e: unknown) => {
        lastOk = null;
        rejected = e instanceof PermanentError ? key : null;
        // Con el límite diario agotado, o un fallo permanente fuera de sesión, no hay reintentos: no se anuncia «reconectando».
        const final = e instanceof RateLimitError || (rejected !== null && !stockMarketOpen(symbol, now));
        if (!ac.signal.aborted) opts.onStatus?.(final ? 'closed' : 'reconnecting');
      })
      .finally(() => {
        busy = false;
      });
  };
  opts.onStatus?.(usesApi(symbol) || usesAlpha(symbol) || keyFor(symbol) ? 'polling' : 'closed');
  const id = setInterval(poll, STOCK_POLL_MS);
  return {
    close: () => {
      clearInterval(id);
      ac.abort();
    },
  };
}
