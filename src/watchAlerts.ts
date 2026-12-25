import { useEffect, useRef, useState } from 'react';
import { evaluateAlerts, loadAlerts } from './alerts';
import { alphaStale, usesAlpha } from './alphavantage';
import { saveAlertsTracked } from './backup';
import { usesEodhd } from './eodhd';
import type { KV } from './drawings';
import { stockKey } from './market';
import { alertPollDue } from './quota';
import { fetchStockQuote } from './quotes';
import { isStockSymbol } from './stockSymbol';
import { fetchTickers } from './ticker';
import { alertText, type AlertNotice } from './useAlerts';
import { ALERTS_SAVED } from './widgetSync';

const POLL_MS = 30_000;
/** Menor que la espera entre rondas: con la caché de 5 min una ronda podía repetir el precio anterior. */
const QUOTE_MAX_AGE_MS = 60_000;

export const hasActiveAlerts = (store: KV, symbol: string): boolean => loadAlerts(store, symbol).some((a) => a.firedAt === null);

/** Disparos ya avisados que no se han podido guardar: siguen activos en disco y no hay que repetirlos. */
const unsavedNotices = new Set<string>();

/** Evalúa las alertas guardadas con precios nuevos. */
export function checkWatched(store: KV, prices: Record<string, number>, now: number): AlertNotice[] {
  const out: AlertNotice[] = [];
  for (const [symbol, price] of Object.entries(prices)) {
    const r = evaluateAlerts(loadAlerts(store, symbol), symbol, price, now);
    if (!r.fired.length) continue;
    const saved = saveAlertsTracked(store, symbol, r.alerts);
    for (const a of r.fired) {
      if (!unsavedNotices.has(a.id)) out.push({ id: a.id, text: alertText(a) });
      if (saved) unsavedNotices.delete(a.id);
      else unsavedNotices.add(a.id);
    }
  }
  return out;
}

/** Acciones que se pueden consultar: Toronto va por Alpha Vantage y no necesita la clave de Twelve Data. */
export const pollableStocks = (symbols: string[], key: string): string[] =>
  symbols.filter((s) => isStockSymbol(s) && (key !== '' || usesAlpha(s) || usesEodhd(s)));

/** Precio con el que evaluar una acción, o null si solo hay un cierre caducado. */
export async function stockAlertPrice(symbol: string, key: string, signal: AbortSignal): Promise<number | null> {
  const { price, stale } = await fetchStockQuote(symbol, key, signal, QUOTE_MAX_AGE_MS);
  // alphaStale mira la caché de Alpha Vantage, que no dice nada de un dato de EODHD
  return stale || (!usesEodhd(symbol) && alphaStale(symbol, '1d')) ? null : price;
}

/** Vigila las alertas de la watchlist salvo el símbolo abierto, que ya lo evalúa useAlerts. */
export function useWatchAlerts(watchlist: string[], active: string) {
  const [notices, setNotices] = useState<AlertNotice[]>([]);
  const list = watchlist.filter((s) => s !== active).join(',');
  const stocksAt = useRef(0);

  useEffect(() => {
    const ac = new AbortController();
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true;
      const watched = (list ? list.split(',') : []).filter((s) => hasActiveAlerts(localStorage, s));
      const show = (prices: Record<string, number>) => {
        if (ac.signal.aborted) return;
        const fired = checkWatched(localStorage, prices, Date.now());
        if (!fired.length) return;
        setNotices((n) => [...n, ...fired]);
        window.dispatchEvent(new Event(ALERTS_SAVED));
      };
      try {
        const crypto = watched.filter((s) => !isStockSymbol(s));
        if (crypto.length) {
          try {
            const prices: Record<string, number> = {};
            for (const t of Object.values(await fetchTickers(crypto, ac.signal))) {
              if (t.lastPrice !== null) prices[t.symbol] = t.lastPrice;
            }
            show(prices);
          } catch {
            // Un fallo de cripto no deja sin revisar las acciones.
          }
        }
        const key = stockKey();
        const stocks = pollableStocks(watched, key);
        const due = alertPollDue(stocks.length, stocksAt.current, Date.now());
        if (due) stocksAt.current = Date.now();
        for (const s of due ? stocks : []) {
          try {
            const price = await stockAlertPrice(s, key, ac.signal);
            if (price !== null) show({ [s]: price });
          } catch {
            // Una acción que falla no deja sin revisar las demás.
          }
        }
      } catch {
        // Fallo de red o de cupo: se reintenta en la siguiente vuelta.
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [list]);

  const dismiss = (id: string) => setNotices((n) => n.filter((x) => x.id !== id));
  return { notices, dismiss };
}
