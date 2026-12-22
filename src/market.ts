/** Elige la fuente de velas según el símbolo: Binance (cripto) o Twelve Data (acciones de EE. UU.). */
import { fetchKlines, fetchOlder, openKlineStream, type Interval, type StreamHandle, type StreamOptions } from './binance';
import type { Candle } from './indicators';
import { RateLimitError } from './rateLimit';
import { isStockSymbol } from './stockSymbol';
import { fetchStockCandles, TWELVE_KEY_STORAGE } from './twelvedata';

export const STOCK_POLL_MS = 60_000;

export function stockKey(): string {
  try {
    return localStorage.getItem(TWELVE_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function fetchCandles(symbol: string, interval: Interval, limit = 1000, signal?: AbortSignal): Promise<Candle[]> {
  return isStockSymbol(symbol)
    ? fetchStockCandles(symbol, interval, stockKey(), limit, undefined, signal)
    : fetchKlines(symbol, interval, limit, undefined, signal);
}

export function fetchOlderCandles(symbol: string, interval: Interval, firstTime: number): Promise<Candle[]> {
  if (!isStockSymbol(symbol)) return fetchOlder(symbol, interval, firstTime);
  // end_date es inclusivo: se descarta la vela que ya se tiene
  return fetchStockCandles(symbol, interval, stockKey(), 1000, firstTime).then((rows) => rows.filter((c) => c.time < firstTime));
}

/** Las acciones no tienen stream: se piden las últimas 500 velas (cubre los huecos) cada minuto, solo con la pestaña visible. */
export function openCandleStream(symbol: string, interval: Interval, opts: StreamOptions): StreamHandle {
  if (!isStockSymbol(symbol)) return openKlineStream(symbol, interval, opts);
  const ac = new AbortController();
  // Con el límite por minuto la consulta queda en espera: no se apila otra encima.
  let busy = false;
  const poll = () => {
    if (busy) return;
    const key = stockKey();
    if (!key) return opts.onStatus?.('closed');
    if (document.hidden) return;
    busy = true;
    fetchStockCandles(symbol, interval, key, 500, undefined, ac.signal)
      .then((rows) => {
        if (ac.signal.aborted) return;
        for (const candle of rows) opts.onEvent({ candle, closed: false });
        opts.onStatus?.('polling');
      })
      .catch((e: unknown) => {
        // Con el límite diario agotado no hay reintentos: no se anuncia «reconectando».
        if (!ac.signal.aborted) opts.onStatus?.(e instanceof RateLimitError ? 'closed' : 'reconnecting');
      })
      .finally(() => {
        busy = false;
      });
  };
  opts.onStatus?.(stockKey() ? 'polling' : 'closed');
  const id = setInterval(poll, STOCK_POLL_MS);
  return {
    close: () => {
      clearInterval(id);
      ac.abort();
    },
  };
}
