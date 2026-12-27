import { ApiError } from '../packages/contract/src/client';
import { tr } from './i18n';
import { TransientError } from './alphavantage';
import { backfillLimit, minIntervalMs, type Interval } from './binance';
import { fetchCandles, fetchOlderCandles, openCandleStream } from './market';
import { RateLimitError } from './rateLimit';
import type { Candle } from './indicators';
import { errMsg } from './errMsg';

export const GAP_RETRY_MS = 5000;
const GAP_RETRY_MAX_MS = 60_000;
const MAX_GAP_PAGES = 10;

export const NO_DATA = tr('No hay datos de este valor en esta temporalidad', 'No data for this symbol on this timeframe');

/** Los errores de red y de formato del navegador llegan en inglés y en jerga. */
const feedError = (e: unknown): string => {
  if (e instanceof TypeError) return tr('Sin conexión con la fuente de datos', 'Cannot reach the data source');
  if (e instanceof SyntaxError) return tr('La fuente de datos ha respondido con un error', 'The data source returned an error');
  return errMsg(e);
};

/** Red, espera agotada, error del servidor o 429 de Binance: merece otro intento. Una clave o un símbolo mal, no. */
const isTransient = (e: unknown): boolean =>
  (e instanceof ApiError && (e.status === 429 || e.status >= 500)) ||
  e instanceof TypeError || e instanceof TransientError || (e instanceof Error && (e.name === 'TimeoutError' || /^(Binance (429|5\d\d)|(Twelve Data|Alpha Vantage) 5\d\d)/.test(e.message)));

export interface FeedHandlers {
  /** Histórico (carga inicial o tramo antiguo): no pisa lo que ya haya llegado en directo. */
  onHistory: (rows: Candle[]) => void;
  /** Velas nuevas, del directo o recuperadas tras un corte. */
  onUpdate: (rows: Candle[]) => void;
  onError: (message: string | null) => void;
  onStatus: (status: string) => void;
}

/** Velas de un símbolo y temporalidad. Tras `close` no vuelve a avisar de nada. */
export function openCandleFeed(symbol: string, interval: Interval, handlers: FeedHandlers) {
  const ac = new AbortController();
  let last: number | undefined;
  let loadingOlder = false;
  let olderFailed = false;
  const track = (rows: Candle[]) => {
    for (const c of rows) if (last === undefined || c.time > last) last = c.time;
  };

  let firstFailures = 0;
  let firstRetry: ReturnType<typeof setTimeout> | undefined;
  const loadHistory = () => {
    fetchCandles(symbol, interval, 1000, ac.signal)
      .then((rows) => {
        if (ac.signal.aborted) return;
        track(rows);
        handlers.onHistory(rows);
        if (rows.length === 0) handlers.onError(NO_DATA);
        else if (firstFailures > 0) handlers.onError(null);
      })
      .catch((e: unknown) => {
        // El límite de consultas tiene su propio aviso (LimitNotice).
        if (ac.signal.aborted || e instanceof RateLimitError) return;
        handlers.onError(feedError(e));
        if (isTransient(e)) firstRetry = setTimeout(loadHistory, Math.min(GAP_RETRY_MS * 2 ** firstFailures++, GAP_RETRY_MAX_MS));
      });
  };
  loadHistory();

  const update = (rows: Candle[]) => {
    if (ac.signal.aborted) return;
    track(rows);
    handlers.onUpdate(rows);
  };

  // Corte sin rellenar: desde qué vela falta historia. El directo avanza `last`, así que se guarda aparte.
  let gapFrom: number | undefined;
  let latestRun = 0;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const fillGap = async () => {
    clearTimeout(retry);
    const run = ++latestRun;
    const from = gapFrom;
    try {
      let rows = await fetchCandles(symbol, interval, backfillLimit(from, Date.now(), minIntervalMs(interval)), ac.signal);
      // Una sola consulta no pasa de 1000 velas: se pagina hacia atrás hasta enlazar.
      for (let page = 0; page < MAX_GAP_PAGES && from !== undefined && rows.length > 0 && rows[0].time > from; page++) {
        if (ac.signal.aborted) return;
        const first = rows[0].time;
        const older = (await fetchOlderCandles(symbol, interval, first)).filter((c) => c.time < first);
        if (older.length === 0) break;
        rows = [...older, ...rows];
      }
      if (run !== latestRun) return;
      gapFrom = undefined;
      // Si la carga inicial falló sin red, su aviso ya no vale.
      if (rows.length > 0) handlers.onError(null);
      // La paginación puede traer velas anteriores al corte: no son nuevas.
      update(from === undefined ? rows : rows.filter((c) => c.time >= from));
    } catch (e) {
      if (ac.signal.aborted || run !== latestRun) return;
      // El límite de consultas pasa solo: se reintenta sin mostrarlo.
      if (!(e instanceof RateLimitError) && !isTransient(e)) return handlers.onError(feedError(e));
      retry = setTimeout(fillGap, Math.min(GAP_RETRY_MS * 2 ** failures++, GAP_RETRY_MAX_MS));
    }
  };

  const stream = openCandleStream(symbol, interval, {
    onEvent: (e) => update([e.candle]),
    onStatus: (status) => {
      if (ac.signal.aborted) return;
      handlers.onStatus(status);
      // En acciones «polling» llega tras cada consulta correcta: el error anterior ya no vale.
      if (status === 'polling') handlers.onError(null);
    },
    onReconnect: () => {
      // El stream solo trae la vela en curso: se piden por REST las del corte.
      gapFrom ??= last;
      failures = 0;
      void fillGap();
    },
  });

  return {
    loadOlder(before: number) {
      if (loadingOlder || ac.signal.aborted) return;
      loadingOlder = true;
      fetchOlderCandles(symbol, interval, before)
        .then((rows) => {
          if (ac.signal.aborted) return;
          if (rows.length > 0) handlers.onHistory(rows);
          // Solo se borra el aviso propio, no el de otra carga.
          if (olderFailed) handlers.onError(null);
          olderFailed = false;
        })
        .catch((e: unknown) => {
          if (ac.signal.aborted || e instanceof RateLimitError) return;
          olderFailed = true;
          handlers.onError(feedError(e));
        })
        .finally(() => {
          loadingOlder = false;
        });
    },
    close() {
      ac.abort();
      clearTimeout(retry);
      clearTimeout(firstRetry);
      stream.close();
    },
  };
}
