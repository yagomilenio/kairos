import { backfillLimit, minIntervalMs, type Interval } from './binance';
import { fetchCandles, fetchOlderCandles, openCandleStream } from './market';
import { RateLimitError } from './rateLimit';
import type { Candle } from './indicators';
import { errMsg } from './errMsg';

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
  const track = (rows: Candle[]) => {
    for (const c of rows) if (last === undefined || c.time > last) last = c.time;
  };

  fetchCandles(symbol, interval, 1000, ac.signal)
    .then((rows) => {
      if (ac.signal.aborted) return;
      track(rows);
      handlers.onHistory(rows);
    })
    .catch((e: unknown) => {
      // El límite de consultas tiene su propio aviso (LimitNotice).
      if (!ac.signal.aborted && !(e instanceof RateLimitError)) handlers.onError(errMsg(e));
    });

  const update = (rows: Candle[]) => {
    if (ac.signal.aborted) return;
    track(rows);
    handlers.onUpdate(rows);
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
      fetchCandles(symbol, interval, backfillLimit(last, Date.now(), minIntervalMs(interval)), ac.signal)
        .then(update)
        .catch(() => {
          /* sin red otra vez: el siguiente corte volverá a intentarlo */
        });
    },
  });

  return {
    loadOlder(before: number) {
      if (loadingOlder || ac.signal.aborted) return;
      loadingOlder = true;
      fetchOlderCandles(symbol, interval, before)
        .then((rows) => {
          if (!ac.signal.aborted && rows.length > 0) handlers.onHistory(rows);
        })
        .catch(() => {})
        .finally(() => {
          loadingOlder = false;
        });
    },
    close() {
      ac.abort();
      stream.close();
    },
  };
}
