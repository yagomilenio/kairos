/** Copia las alertas activas al backend opcional. La evaluación local sigue igual y cubre cualquier fallo. */
import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { ApiError, createClient, type KairosClient, type Provider } from '../packages/contract/src/client';
import { timeoutSignal } from './abort';
import { activeAlerts, markFired, markServerChecked, type PriceAlert } from './alerts';
import { apiToken, apiUrl } from './apiSource';
import { stockParts } from './stockSymbol';
import { alertText, type AlertNotice } from './useAlerts';
import { ALERTS_FIRED, ALERTS_SAVED } from './widgetSync';

/** Fuera de la copia de seguridad de la app: el token es de este dispositivo. */
export const SYNC_KEY = 'kairos:api-alerts';
const SYNC_MS = 300_000;
const TIMEOUT_MS = 20_000;

interface SyncState {
  url: string;
  token: string;
  /** id local → id en el servidor */
  ids: Record<string, string>;
}

type Store = Parameters<typeof activeAlerts>[0];
type Client = Pick<KairosClient, 'registerDevice' | 'listAlerts' | 'createAlert' | 'deleteAlert'>;

function providers(symbol: string): Provider[] {
  const stock = stockParts(symbol);
  if (!stock) return ['binance'];
  return stock.country === 'Canada' ? ['eodhd', 'alphavantage'] : ['twelvedata'];
}

function loadState(store: Store, url: string): SyncState | null {
  try {
    const s = JSON.parse(store.getItem(SYNC_KEY) ?? 'null') as SyncState | null;
    return s && s.url === url && typeof s.token === 'string' && s.ids ? s : null;
  } catch {
    return null;
  }
}

async function create(client: Client, a: PriceAlert): Promise<string | null> {
  for (const provider of providers(a.symbol)) {
    try {
      return (await client.createAlert({ provider, symbol: a.symbol, direction: a.dir, price: a.price })).id;
    } catch (e) {
      // Solo se prueba el siguiente si este servidor no tiene el proveedor.
      if (!(e instanceof ApiError && e.code === 'bad_request')) throw e;
    }
  }
  return null;
}

/** Una ronda de sincronización. Devuelve las alertas que ha disparado el servidor. */
export async function syncAlerts(store: Store, url: string, connect: (token?: string) => Client): Promise<PriceAlert[]> {
  let state = loadState(store, url);
  if (!state) {
    // Sin alertas activas no se registra nada en el servidor.
    if (!activeAlerts(store).some((a) => !a.line)) return [];
    state = { url, token: (await connect().registerDevice()).token, ids: {} };
    // Si no se puede guardar el token, falla aquí en vez de crear alertas sin dueño.
    store.setItem(SYNC_KEY, JSON.stringify(state));
  }
  const client = connect(state.token);
  const save = () => store.setItem(SYNC_KEY, JSON.stringify(state));
  try {
    const remote = new Map((await client.listAlerts()).map((a) => [a.id, a]));
    // las de línea no van al servidor: solo admite un nivel fijo
    const active = activeAlerts(store).filter((a) => !a.line);
    const fired: PriceAlert[] = [];
    const times: Record<string, number> = {};
    for (const a of active) {
      const at = remote.get(state.ids[a.id])?.triggeredAt;
      if (at === undefined) continue;
      times[a.id] = at;
      fired.push({ ...a, firedAt: at });
    }
    if (fired.length) markFired(store, times);
    const checked: Record<string, number> = {};
    for (const a of active) {
      const at = remote.get(state.ids[a.id])?.checkedAt;
      if (at !== undefined) checked[a.id] = at;
    }
    markServerChecked(store, checked);

    const pending = active.filter((a) => !(a.id in times));
    const ids: Record<string, string> = {};
    for (const a of pending) if (remote.has(state.ids[a.id])) ids[a.id] = state.ids[a.id];
    const keep = new Set(Object.values(ids));
    // Borradas, disparadas o huérfanas: fuera del servidor para no gastar cupo.
    for (const id of remote.keys()) if (!keep.has(id)) await client.deleteAlert(id);
    state.ids = ids;
    save();
    for (const a of pending) {
      if (a.id in ids) continue;
      const id = await create(client, a);
      if (id === null) continue;
      ids[a.id] = id;
      save();
    }
    return fired;
  } catch (e) {
    // Token que el servidor ya no conoce: la siguiente ronda registra otro.
    if (e instanceof ApiError && e.code === 'unauthorized') store.removeItem(SYNC_KEY);
    throw e;
  }
}

const connect = (token?: string) =>
  createClient({ baseUrl: apiUrl(), token, apiToken: apiToken(), fetch: (input, init) => fetch(input, { ...init, signal: timeoutSignal(TIMEOUT_MS) }) });

/** Sincroniza al abrir, al cambiar las alertas y cada cinco minutos. Sin VITE_API_URL no hace nada. */
export function useServerAlerts() {
  const [notices, setNotices] = useState<AlertNotice[]>([]);

  useEffect(() => {
    const url = apiUrl();
    // En la APK sincroniza el código nativo; hacerlo aquí registraría un segundo dispositivo.
    if (!url || Capacitor.getPlatform() === 'android') return;
    let busy = false;
    let again = false;
    let stopped = false;
    const shown = new Set<string>();
    const round = async () => {
      const fired = await syncAlerts(localStorage, url, connect);
      const fresh = fired.filter((a) => !shown.has(a.id));
      if (stopped) return;
      // Siempre: hay que releer la hora de la última comprobación.
      window.dispatchEvent(new Event(ALERTS_FIRED));
      if (!fresh.length) return;
      for (const a of fresh) shown.add(a.id);
      setNotices((n) => [...n, ...fresh.map((a) => ({ id: a.id, text: alertText(a) }))]);
      window.dispatchEvent(new Event(ALERTS_SAVED));
    };
    const run = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      do {
        again = false;
        try {
          // Con varias pestañas, de una en una para no duplicar registros ni alertas.
          if (navigator.locks) await navigator.locks.request(SYNC_KEY, round);
          else await round();
        } catch {
          // API caída o sin cupo: queda la evaluación local.
        }
      } while (again && !stopped);
      busy = false;
    };
    const changed = () => void run();
    changed();
    window.addEventListener(ALERTS_SAVED, changed);
    const timer = setInterval(changed, SYNC_MS);
    return () => {
      stopped = true;
      window.removeEventListener(ALERTS_SAVED, changed);
      clearInterval(timer);
    };
  }, []);

  const dismiss = (id: string) => setNotices((n) => n.filter((x) => x.id !== id));
  return { notices, dismiss };
}
