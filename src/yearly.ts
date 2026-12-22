/** Velas de 1 año: ninguna fuente las ofrece, se construyen agrupando las mensuales por año natural (UTC). */
import { fetchKlines, openKlineStream, type StreamHandle, type StreamOptions } from './binance';
import type { Candle } from './indicators';

export const YEAR_SOURCE_MONTHS = 1000;
const RETRY_MS = 10_000;

const yearStart = (time: number) => Date.UTC(new Date(time).getUTCFullYear(), 0, 1);

/** Espera las velas mensuales en orden ascendente. */
export function toYears(months: Candle[]): Candle[] {
  const years: Candle[] = [];
  for (const m of months) {
    const time = yearStart(m.time);
    const y = years[years.length - 1];
    if (y?.time !== time) years.push({ ...m, time });
    else {
      y.high = Math.max(y.high, m.high);
      y.low = Math.min(y.low, m.low);
      y.close = m.close;
      y.volume += m.volume;
    }
  }
  return years;
}

/**
 * Directo anual sobre el stream mensual. No emite hasta tener por REST los meses anteriores:
 * con solo el mes en curso, la vela del año saldría con apertura, máximo y mínimo falsos.
 */
export function openYearStream(symbol: string, opts: StreamOptions): StreamHandle {
  const months = new Map<number, Candle>();
  let ac = new AbortController();
  let loaded = false;
  let loading = false;
  let retryAt = 0;
  let last: { time: number; closed: boolean } | undefined;

  const emit = () => {
    if (!loaded || !last) return;
    const year = yearStart(last.time);
    const rows = [...months.values()].filter((c) => yearStart(c.time) === year).sort((a, b) => a.time - b.time);
    const closed = last.closed && new Date(last.time).getUTCMonth() === 11;
    opts.onEvent({ candle: toYears(rows)[0], closed });
  };

  const load = () => {
    if (loaded || loading || Date.now() < retryAt) return;
    loading = true;
    const { signal } = ac;
    fetchKlines(symbol, '1M', 24, undefined, signal)
      .then((rows) => {
        if (signal.aborted) return;
        // Lo recibido en directo es más reciente que la respuesta REST.
        for (const c of rows) if (!months.has(c.time)) months.set(c.time, c);
        loaded = true;
        loading = false;
        emit();
      })
      .catch(() => {
        if (signal.aborted) return;
        loading = false;
        retryAt = Date.now() + RETRY_MS;
      });
  };

  const stream = openKlineStream(symbol, '1M', {
    ...opts,
    onEvent: ({ candle, closed }) => {
      months.set(candle.time, candle);
      last = { time: candle.time, closed };
      load();
      emit();
    },
    onReconnect: () => {
      // Los meses guardados pueden haber cambiado durante el corte.
      ac.abort();
      ac = new AbortController();
      months.clear();
      loaded = loading = false;
      last = undefined;
      opts.onReconnect?.();
    },
  });

  return {
    close() {
      ac.abort();
      stream.close();
    },
  };
}
