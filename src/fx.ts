import { tr } from './i18n';
/** Precios de acciones en euros: cada vela se divide por el cambio EURUSDT de Binance de su fecha. */
import { useEffect, useMemo, useState } from 'react';
import { backfillLimit, candleCloseTime, fetchKlines, MAX_KLINES, mergeCandles, type Interval } from './binance';
import { errMsg } from './errMsg';
import type { Candle } from './indicators';

const PAIR = 'EURUSDT';
const REFRESH_MS = 60_000;

/**
 * Un solo cambio por vela: el último diario anterior a su cierre (en semanal, mensual y anual, el del
 * final del periodo). Las velas anteriores al primer cambio conocido se descartan.
 */
export function toEur(bars: Candle[], rates: Candle[], interval: Interval): Candle[] {
  const out: Candle[] = [];
  let i = -1;
  for (const b of bars) {
    const end = candleCloseTime(b.time, interval);
    while (i + 1 < rates.length && rates[i + 1].time < end) i++;
    if (i < 0) continue;
    const r = rates[i].close;
    out.push({ ...b, open: b.open / r, high: b.high / r, low: b.low / r, close: b.close / r });
  }
  return out;
}

let cache: Candle[] = [];
let pending: Promise<Candle[]> | null = null;

/** La primera vez baja todo el histórico diario; después, solo desde el último día conocido. */
async function download(): Promise<Candle[]> {
  let rows = cache;
  for (;;) {
    const from = rows.length ? rows[rows.length - 1].time : 0;
    const limit = backfillLimit(from || undefined, Date.now(), 86_400_000);
    const page = await fetchKlines(PAIR, '1d', limit, from ? undefined : Date.now());
    rows = mergeCandles(rows, page);
    if (from) break;
    // Hacia atrás hasta que no quede nada.
    let older = page;
    while (older.length === MAX_KLINES) {
      older = await fetchKlines(PAIR, '1d', MAX_KLINES, older[0].time - 1);
      rows = mergeCandles(older, rows);
    }
    break;
  }
  cache = rows;
  return rows;
}

const loadRates = () => (pending ??= download().finally(() => (pending = null)));

export function useEur(bars: Candle[], interval: Interval, active: boolean) {
  const [rates, setRates] = useState(cache);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let off = false;
    const load = () =>
      loadRates().then(
        (rows) => {
          if (off) return;
          setRates(rows);
          setError(null);
        },
        (e: unknown) => {
          if (!off) setError(tr(`No se pudo obtener el cambio EUR/USD: ${errMsg(e)}`, `Could not get the EUR/USD rate: ${errMsg(e)}`));
        },
      );
    void load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [active]);

  const shown = useMemo(() => (active ? toEur(bars, rates, interval) : bars), [active, bars, rates, interval]);
  /** Pedir velas anteriores al primer cambio gastaría cupo sin enseñar nada. */
  const noOlder = active && bars.length > 0 && rates.length > 0 && bars[0].time < rates[0].time;
  return { bars: shown, error: active ? error : null, noOlder };
}
