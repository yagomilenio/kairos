import { useEffect, useState } from 'react';
import { barsNeeded, evaluateAlerts, evaluateBars, loadAlerts, markChecked, type EvalResult } from './alerts';
import { usesAlpha } from './alphavantage';
import { saveAlertsTracked } from './backup';
import { usesEodhd } from './eodhd';
import { usesSahmk } from './sahmk';
import { usesIndian } from './indianapi';
import { usesOanor } from './oanor';
import type { KV } from './drawings';
import { usesEodhdHistory } from './eodhdHistory';
import { usesJQuants } from './jquants';
import { stockKey } from './market';
import { alertPollDue, POLLS_KEY, type Poll } from './quota';
import { usesApi } from './apiSource';
import { isSparceroSymbol, usesSparcero } from './sparcero';
import { fetchKlines } from './binance';
import { fetchStockQuote } from './quotes';
import { isStockSymbol } from './stockSymbol';
import { fetchTickers } from './ticker';
import { alertText, type AlertNotice } from './useAlerts';
import { ALERTS_FIRED, ALERTS_SAVED, leftToPhone } from './widgetSync';

const POLL_MS = 30_000;
/** Menor que la espera entre rondas: con la caché de 5 min una ronda podía repetir el precio anterior. */
const QUOTE_MAX_AGE_MS = 60_000;

export const hasActiveAlerts = (store: KV, symbol: string): boolean => loadAlerts(store, symbol).some((a) => a.firedAt === null);

/** Disparos ya avisados que no se han podido guardar: siguen activos en disco y no hay que repetirlos. */
const unsavedNotices = new Set<string>();

/** Evalúa las alertas guardadas con precios nuevos. */
export function checkWatched(store: KV, prices: Record<string, number>, now: number): AlertNotice[] {
  const out: AlertNotice[] = [];
  if (leftToPhone()) return out;
  for (const [symbol, price] of Object.entries(prices)) {
    const r = evaluateAlerts(loadAlerts(store, symbol), symbol, price, now);
    out.push(...keep(store, symbol, { alerts: markChecked(r.alerts, now), fired: r.fired }));
  }
  return out;
}

function keep(store: KV, symbol: string, r: EvalResult): AlertNotice[] {
  const out: AlertNotice[] = [];
  const saved = saveAlertsTracked(store, symbol, r.alerts);
  for (const a of r.fired) {
    if (!unsavedNotices.has(a.id)) out.push({ id: a.id, text: alertText(a) });
    if (saved) unsavedNotices.delete(a.id);
    else unsavedNotices.add(a.id);
  }
  return out;
}

/** Toques entre consultas, con velas de 1 minuto. Solo cripto: en acciones gastarían cupo. */
export async function checkBars(store: KV, symbols: string[], signal: AbortSignal): Promise<AlertNotice[]> {
  const out: AlertNotice[] = [];
  for (const symbol of symbols) {
    if (isStockSymbol(symbol)) continue;
    const limit = barsNeeded(loadAlerts(store, symbol), Date.now());
    if (!limit) continue;
    // La marca es la hora de la petición: lo posterior se mira en la siguiente.
    const at = Date.now();
    try {
      const bars = await fetchKlines(symbol, '1m', limit, undefined, signal);
      if (signal.aborted || leftToPhone()) break;
      // Se relee: las alertas pueden haber cambiado durante la petición.
      out.push(...keep(store, symbol, evaluateBars(loadAlerts(store, symbol), symbol, bars, at)));
    } catch {
      // Sin velas no avanza la marca; la siguiente vuelta cubre el hueco.
    }
  }
  return out;
}

/** Acciones que se pueden consultar: Toronto va por Alpha Vantage y no necesita la clave de Twelve Data. */
export const pollableStocks = (symbols: string[], key: string): string[] =>
  symbols.filter((s) => isStockSymbol(s) && !usesJQuants(s) && !usesEodhdHistory(s) && (isSparceroSymbol(s) ? usesSparcero(s) : key !== '' || usesApi(s) || usesAlpha(s) || usesEodhd(s) || usesSahmk(s) || usesIndian(s) || usesOanor(s)));

/** «pending»: el precio sirve para evaluar, pero falta el cierre. */
export type AlertPrice = number | null | { price: number | null; pending: true };

/** Precio con el que evaluar una acción, o null si solo hay un cierre caducado. */
export async function stockAlertPrice(symbol: string, key: string, signal: AbortSignal): Promise<AlertPrice> {
  const { price, stale, pending } = await fetchStockQuote(symbol, key, signal, QUOTE_MAX_AGE_MS);
  const usable = stale ? null : price;
  return pending ? { price: usable, pending } : usable;
}

/** Se guarda para que recargar la app no vuelva a gastar cupo. */
function loadPolls(store: KV): Record<string, Poll> {
  try {
    return (JSON.parse(store.getItem(POLLS_KEY) ?? 'null') as Record<string, Poll> | null) ?? {};
  } catch {
    return {};
  }
}

function savePoll(store: KV, symbol: string, poll: Poll): void {
  try {
    store.setItem(POLLS_KEY, JSON.stringify({ ...loadPolls(store), [symbol]: poll }));
  } catch {
    // Sin almacenamiento se consulta en cada vuelta.
  }
}

/** Consulta las acciones a las que les toque y entrega cada precio. */
export async function pollStocks(
  store: KV,
  stocks: string[],
  price: (symbol: string) => Promise<AlertPrice>,
  show: (prices: Record<string, number>) => void,
  signal: AbortSignal,
): Promise<void> {
  for (const s of stocks) {
    if (signal.aborted) return;
    const now = Date.now();
    const last = loadPolls(store)[s];
    if (!alertPollDue(s, last, stocks.length, now)) continue;
    const ok = last?.ok ?? 0;
    savePoll(store, s, { ...last, at: now, ok });
    // Una consulta cancelada (cambio de símbolo) no entrega precio: se repite en la siguiente vuelta.
    // Si la clave cambia durante la consulta, no se pisa el reinicio de esperas.
    const reset = () => loadPolls(store)[s]?.at === 0;
    const undo = () => {
      if (!reset()) savePoll(store, s, { ...last, at: last?.at ?? 0, ok });
    };
    try {
      const p = await price(s);
      if (signal.aborted) return undo();
      const pending = typeof p === 'object' && p !== null;
      const value = pending ? p.price : p;
      if (!reset()) savePoll(store, s, { at: now, ok: pending || value === null ? ok : now, pending });
      if (value !== null) show({ [s]: value });
    } catch {
      if (signal.aborted) return undo();
      // Una acción que falla no deja sin revisar las demás.
    }
  }
}

/** Vigila las alertas de la watchlist salvo el símbolo abierto, que ya lo evalúa useAlerts. */
export function useWatchAlerts(watchlist: string[], active: string) {
  const [notices, setNotices] = useState<AlertNotice[]>([]);
  const list = watchlist.filter((s) => s !== active).join(',');

  useEffect(() => {
    const ac = new AbortController();
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true;
      const watched = (list ? list.split(',') : []).filter((s) => hasActiveAlerts(localStorage, s));
      const publish = (fired: AlertNotice[]) => {
        // Quien muestra el símbolo abierto relee las marcas.
        window.dispatchEvent(new Event(ALERTS_FIRED));
        if (!fired.length) return;
        setNotices((n) => [...n, ...fired]);
        window.dispatchEvent(new Event(ALERTS_SAVED));
      };
      const show = (prices: Record<string, number>) => {
        if (!ac.signal.aborted) publish(checkWatched(localStorage, prices, Date.now()));
      };
      try {
        // Sin await: retrasaría la hora de las consultas y la ronda siguiente las vería sin vencer.
        const bars = checkBars(localStorage, [...new Set([...(list ? list.split(',') : []), active])], ac.signal).then((fired) => {
          if (!ac.signal.aborted) publish(fired);
        });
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
        await pollStocks(localStorage, stocks, (x) => stockAlertPrice(x, key, ac.signal), show, ac.signal);
        await bars;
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
  }, [list, active]);

  const dismiss = (id: string) => setNotices((n) => n.filter((x) => x.id !== id));
  return { notices, dismiss };
}
