import type { KV } from './drawings';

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
}

export const alertsKey = (symbol: string): string => `kairos:alerts:${symbol.toUpperCase()}`;

/**
 * ¿El paso de `prev` a `cur` atraviesa el nivel en la dirección dada?
 * - above: venía estrictamente por debajo y ahora está en el nivel o por encima.
 * - below: venía estrictamente por encima y ahora está en el nivel o por debajo.
 * Si `prev` ya estaba exactamente en el nivel, no cuenta como cruce.
 */
export function crossed(dir: AlertDir, level: number, prev: number, cur: number): boolean {
  if (![level, prev, cur].every(Number.isFinite)) return false;
  return dir === 'above' ? prev < level && cur >= level : prev > level && cur <= level;
}

export interface EvalResult {
  alerts: PriceAlert[];
  fired: PriceAlert[];
}

/**
 * Evalúa las alertas de un símbolo con el precio anterior y el actual.
 * - `prev === null` (primera lectura): no dispara nada.
 * - Las alertas ya disparadas o de otro símbolo no se tocan.
 * - Un salto grande dispara todas las alertas cuyo nivel quedó atravesado.
 * No muta la entrada.
 */
export function evaluateAlerts(
  alerts: PriceAlert[],
  symbol: string,
  prev: number | null,
  cur: number,
  now: number,
): EvalResult {
  if (prev === null) return { alerts, fired: [] };
  const fired: PriceAlert[] = [];
  const next = alerts.map((a) => {
    if (a.firedAt !== null || a.symbol !== symbol || !crossed(a.dir, a.price, prev, cur)) return a;
    const done = { ...a, firedAt: now };
    fired.push(done);
    return done;
  });
  return fired.length ? { alerts: next, fired } : { alerts, fired };
}

/** Un nivel igual al precio actual no se admite: partir de él no cuenta como cruce. */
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
