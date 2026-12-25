import { useEffect, useRef, useState } from 'react';
import { evaluateAlerts, loadAlerts, saveAlerts } from './alerts';
import { usesAlpha } from './alphavantage';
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

/** Evalúa las alertas guardadas con precios nuevos. `prev` conserva la última lectura de cada símbolo. */
export function checkWatched(store: KV, prices: Record<string, number>, prev: Map<string, number>, now: number): AlertNotice[] {
  const out: AlertNotice[] = [];
  for (const [symbol, price] of Object.entries(prices)) {
    const r = evaluateAlerts(loadAlerts(store, symbol), symbol, prev.get(symbol) ?? null, price, now);
    prev.set(symbol, price);
    if (!r.fired.length) continue;
    saveAlerts(store, symbol, r.alerts);
    out.push(...r.fired.map((a) => ({ id: a.id, text: alertText(a) })));
  }
  return out;
}

/** Acciones que se pueden consultar: Toronto va por Alpha Vantage y no necesita la clave de Twelve Data. */
export const pollableStocks = (symbols: string[], key: string): string[] =>
  symbols.filter((s) => isStockSymbol(s) && (key !== '' || usesAlpha(s)));

/** Vigila las alertas de la watchlist salvo el símbolo abierto, que ya lo evalúa useAlerts. */
export function useWatchAlerts(watchlist: string[], active: string) {
  const [notices, setNotices] = useState<AlertNotice[]>([]);
  const list = watchlist.filter((s) => s !== active).join(',');
  const last = useRef(new Map<string, number>());
  const stocksAt = useRef(0);

  useEffect(() => {
    const ac = new AbortController();
    const prev = last.current;
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true;
      const watched = (list ? list.split(',') : []).filter((s) => hasActiveAlerts(localStorage, s));
      // Se olvida lo que ya no se vigila: una lectura vieja daría cruces falsos.
      for (const s of prev.keys()) if (!watched.includes(s)) prev.delete(s);
      const show = (prices: Record<string, number>) => {
        if (ac.signal.aborted) return;
        const fired = checkWatched(localStorage, prices, prev, Date.now());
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
            show({ [s]: (await fetchStockQuote(s, key, ac.signal, QUOTE_MAX_AGE_MS)).price });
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
