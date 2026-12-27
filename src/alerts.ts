import type { KV } from './drawings';
import type { Candle } from './indicators';

/** Alertas de precio: lógica pura y persistencia por símbolo. Sin backend: en la web solo evalúan con la pestaña abierta; en Android también AlertWorker. */

export type AlertDir = 'above' | 'below';

export interface PriceAlert {
  id: string;
  symbol: string;
  dir: AlertDir;
  price: number;
  createdAt: number;
  /** Marca de tiempo del disparo; null mientras siga activa. */
  firedAt: number | null;
  /** Última comprobación del precio; es lo que se muestra. */
  checkedAt?: number;
  /** Hasta cuándo se han mirado máximos y mínimos. */
  barsAt?: number;
  /** Última comprobación hecha por el backend opcional. */
  serverCheckedAt?: number;
}

export const alertsKey = (symbol: string): string => `kairos:alerts:${symbol.toUpperCase()}`;

/** ¿Ha alcanzado o superado el precio el nivel? Misma regla que AlertRule en Android. */
export function reached(dir: AlertDir, level: number, price: number): boolean {
  if (!(level > 0) || !(price > 0) || !Number.isFinite(price)) return false;
  return dir === 'above' ? price >= level : price <= level;
}

export interface EvalResult {
  alerts: PriceAlert[];
  fired: PriceAlert[];
}

/**
 * Evalúa las alertas de un símbolo con el precio actual.
 * - Las alertas ya disparadas o de otro símbolo no se tocan.
 * No muta la entrada.
 */
export function evaluateAlerts(
  alerts: PriceAlert[],
  symbol: string,
  price: number,
  now: number,
): EvalResult {
  const fired: PriceAlert[] = [];
  const next = alerts.map((a) => {
    if (a.firedAt !== null || a.symbol !== symbol || !reached(a.dir, a.price, price)) return a;
    const done = { ...a, firedAt: now };
    fired.push(done);
    return done;
  });
  return fired.length ? { alerts: next, fired } : { alerts, fired };
}

const MINUTE_MS = 60_000;
/** Máximo de velas por petición a Binance: unas 16 horas. */
const MAX_BARS = 1000;

/** Velas de 1 minuto que hay que pedir para no dejar huecos en las alertas activas. */
export function barsNeeded(alerts: PriceAlert[], now: number): number {
  const since = Math.min(...alerts.filter((a) => a.firedAt === null).map((a) => a.barsAt ?? a.createdAt));
  if (!Number.isFinite(since)) return 0;
  return Math.max(1, Math.min(Math.floor(now / MINUTE_MS) - Math.floor(since / MINUTE_MS) + 1, MAX_BARS));
}

/**
 * Evalúa con el máximo y el mínimo de las velas. Una vela abierta antes de crear la alerta
 * lleva precios que no cuentan. Misma regla que en el servidor.
 */
export function evaluateBars(alerts: PriceAlert[], symbol: string, bars: Candle[], now: number): EvalResult {
  const fired: PriceAlert[] = [];
  const next = alerts.map((a) => {
    if (a.firedAt !== null || a.symbol !== symbol) return a;
    const hit = bars.some((b) => b.time >= a.createdAt && reached(a.dir, a.price, a.dir === 'above' ? b.high : b.low));
    const done = { ...a, checkedAt: now, barsAt: now, firedAt: hit ? now : null };
    if (hit) fired.push(done);
    return done;
  });
  return { alerts: next, fired };
}

/** Un nivel igual al precio actual no se admite: ya estaría alcanzado. */
export function canCreateAlert(level: number, price: number | null): boolean {
  return price !== null && Number.isFinite(level) && level > 0 && level !== price;
}

/** Dirección natural al crear una alerta: por encima si el nivel está sobre el último precio. */
export function inferDir(level: number, last: number): AlertDir {
  return level >= last ? 'above' : 'below';
}

export function newAlert(symbol: string, dir: AlertDir, price: number, now: number, id: string): PriceAlert {
  return { id, symbol, dir, price, createdAt: now, firedAt: null };
}

export function makeAlertId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/* ---------- persistencia por símbolo ---------- */

function sanitize(raw: unknown, symbol: string): PriceAlert[] {
  if (!Array.isArray(raw)) return [];
  const out: PriceAlert[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id) continue;
    if (o.dir !== 'above' && o.dir !== 'below') continue;
    if (typeof o.price !== 'number' || !Number.isFinite(o.price) || o.price <= 0) continue;
    out.push({
      id: o.id,
      symbol,
      dir: o.dir,
      price: o.price,
      createdAt: typeof o.createdAt === 'number' && Number.isFinite(o.createdAt) ? o.createdAt : 0,
      firedAt: typeof o.firedAt === 'number' && Number.isFinite(o.firedAt) ? o.firedAt : null,
      ...(typeof o.checkedAt === 'number' && Number.isFinite(o.checkedAt) ? { checkedAt: o.checkedAt } : {}),
      ...(typeof o.serverCheckedAt === 'number' && Number.isFinite(o.serverCheckedAt) ? { serverCheckedAt: o.serverCheckedAt } : {}),
      ...(typeof o.barsAt === 'number' && Number.isFinite(o.barsAt) ? { barsAt: o.barsAt } : {}),
    });
  }
  return out;
}

export function loadAlerts(store: KV, symbol: string): PriceAlert[] {
  try {
    const raw = store.getItem(alertsKey(symbol));
    return raw ? sanitize(JSON.parse(raw), symbol) : [];
  } catch {
    return [];
  }
}

export function saveAlerts(store: KV, symbol: string, alerts: PriceAlert[]): boolean {
  try {
    store.setItem(alertsKey(symbol), JSON.stringify(alerts.filter((a) => a.symbol === symbol)));
    return true;
  } catch {
    return false;
  }
}

/* ---------- intercambio con Android ---------- */

type AlertStore = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

const KEY_PREFIX = alertsKey('');

function storedSymbols(store: AlertStore): string[] {
  const out: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key?.startsWith(KEY_PREFIX)) out.push(key.slice(KEY_PREFIX.length));
  }
  return out;
}

/** Alertas sin disparar de todos los símbolos. */
export function activeAlerts(store: AlertStore): PriceAlert[] {
  return storedSymbols(store).flatMap((s) => loadAlerts(store, s).filter((a) => a.firedAt === null));
}

/** Apunta la última comprobación de las alertas activas. */
export const markChecked = (alerts: PriceAlert[], now: number): PriceAlert[] =>
  alerts.map((a) => (a.firedAt === null ? { ...a, checkedAt: now } : a));

/** Apunta cuándo miró el servidor cada alerta (id local → hora). Devuelve si ha cambiado algo. */
export function markServerChecked(store: AlertStore, checked: Record<string, number>): boolean {
  let changed = false;
  for (const symbol of storedSymbols(store)) {
    let dirty = false;
    const next = loadAlerts(store, symbol).map((a) => {
      const at = checked[a.id];
      if (at === undefined || a.serverCheckedAt === at) return a;
      dirty = true;
      return { ...a, serverCheckedAt: at };
    });
    if (dirty) changed = saveAlerts(store, symbol, next) || changed;
  }
  return changed;
}

/** Apunta las alertas que el móvil ha disparado (id → hora). Devuelve si ha cambiado algo. */
export function markFired(store: AlertStore, fired: Record<string, number>): boolean {
  let changed = false;
  for (const symbol of storedSymbols(store)) {
    let dirty = false;
    const next = loadAlerts(store, symbol).map((a) => {
      if (a.firedAt !== null || !(a.id in fired)) return a;
      dirty = true;
      return { ...a, firedAt: fired[a.id] };
    });
    if (dirty) changed = saveAlerts(store, symbol, next) || changed;
  }
  return changed;
}
