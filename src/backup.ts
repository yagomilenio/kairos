import { alertsKey, saveAlerts, type PriceAlert } from './alerts';
import { isDrawing, loadDrawings, saveDrawings, type Drawing, type KV } from './drawings';
import { adoptShared, DEFAULT_SETTINGS, isValidSymbol, loadSettings, normalizeSymbol, sanitize, saveSettings, type Settings } from './settings';

/**
 * Copia de seguridad sincronizable. La lógica es pura (sin red): trabaja sobre un KV
 * y sobre objetos, para poder probarla sin Google.
 *
 * Las marcas de tiempo viven en una clave aparte, así los formatos locales
 * existentes (ajustes y dibujos por símbolo) no cambian y no hace falta migrarlos.
 */

export const SNAPSHOT_VERSION = 1;
const META_KEY = 'kairos:sync-meta';

export interface Stamped<T> {
  updatedAt: number;
  value: T;
}

export interface Snapshot {
  version: typeof SNAPSHOT_VERSION;
  settings: Stamped<Settings>;
  /** Por símbolo. Una lista vacía con marca es un borrado (tombstone), no ausencia. */
  drawings: Record<string, Stamped<Drawing[]>>;
}

interface Meta {
  settings?: number;
  drawings: Record<string, number>;
}

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function loadMeta(store: KV): Meta {
  try {
    const raw = store.getItem(META_KEY);
    const p: unknown = raw ? JSON.parse(raw) : null;
    const r = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    const drawings: Record<string, number> = {};
    if (r.drawings && typeof r.drawings === 'object') {
      for (const [k, v] of Object.entries(r.drawings as Record<string, unknown>)) {
        if (isTime(v) && isValidSymbol(k)) drawings[normalizeSymbol(k)] = v;
      }
    }
    return { settings: isTime(r.settings) ? r.settings : undefined, drawings };
  } catch {
    return { drawings: {} };
  }
}

function saveMeta(store: KV, m: Meta): void {
  try {
    store.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* almacenamiento lleno o bloqueado */
  }
}

const failed = new Set<string>();
const failListeners = new Set<() => void>();

/** Apunta si cada escritura ha salido bien, para avisar mientras quede algo sin guardar. */
function report(key: string, ok: boolean): boolean {
  const before = failed.size;
  if (ok) failed.delete(key);
  else failed.add(key);
  if (failed.size !== before) failListeners.forEach((listener) => listener());
  return ok;
}

export const saveFailed = (): boolean => failed.size > 0;

export function onSaveFailedChange(listener: () => void): () => void {
  failListeners.add(listener);
  return () => void failListeners.delete(listener);
}

/** saveAlerts que además cuenta el fallo para el aviso de cambios sin guardar. */
export const saveAlertsTracked = (store: KV, symbol: string, alerts: PriceAlert[]): boolean =>
  report(alertsKey(symbol), saveAlerts(store, symbol, alerts));

/** Marca los ajustes como modificados ahora. Llamar tras cada saveSettings real. */
export function touchSettings(store: KV, now: number): void {
  const m = loadMeta(store);
  m.settings = now;
  saveMeta(store, m);
}

/** Marca los dibujos de un símbolo como modificados ahora (también si quedan vacíos). */
export function touchDrawings(store: KV, symbol: string, now: number): void {
  const m = loadMeta(store);
  m.drawings[normalizeSymbol(symbol)] = now;
  saveMeta(store, m);
}

/** Lo que cuenta como edición: navegar (símbolo e intervalos) no debe ganar a cambios de otro dispositivo. */
const edited = (s: Settings) => JSON.stringify({ ...sanitize(s), symbol: null, interval: null, extraIntervals: null });

/**
 * Guarda los ajustes y avanza la marca solo si cambia algo más que la navegación. Así el
 * efecto de guardado de la app, que corre también al montar, no marca una recarga como edición.
 * Devuelve true si avanzó la marca.
 */
export function saveSettingsTracked(store: KV, s: Settings, now: number): boolean {
  const changed = edited(loadSettings(store)) !== edited(s);
  if (!report('settings', saveSettings(store, s)) || !changed) return false;
  touchSettings(store, now);
  return true;
}

/** Igual que saveSettingsTracked para los dibujos de un símbolo; vaciar la lista también cuenta como cambio. */
export function saveDrawingsTracked(store: KV, symbol: string, drawings: Drawing[], now: number): boolean {
  if (JSON.stringify(loadDrawings(store, symbol)) === JSON.stringify(drawings)) {
    report(normalizeSymbol(symbol), true); // ya está guardado: retira el aviso de un fallo anterior
    return false;
  }
  if (!report(normalizeSymbol(symbol), saveDrawings(store, symbol, drawings))) return false;
  touchDrawings(store, symbol, now);
  return true;
}

const isDefaultSettings = (s: Settings) => edited(s) === edited(DEFAULT_SETTINGS);

/**
 * Foto del estado local. Lo que existía antes de la sincronización y no tiene marca
 * se adopta con `now`, y la marca se guarda. Unos ajustes sin tocar (valores por defecto)
 * llevan marca 0, para que un dispositivo nuevo nunca pise lo que haya en Drive.
 */
export function buildSnapshot(store: KV, now: number, extraSymbols: string[] = []): Snapshot {
  const settings = loadSettings(store);
  const meta = loadMeta(store);
  let dirty = false;

  if (meta.settings === undefined) {
    meta.settings = isDefaultSettings(settings) ? 0 : now;
    dirty = true;
  }

  const symbols = new Set<string>([...Object.keys(meta.drawings), ...settings.watchlist, settings.symbol, ...extraSymbols]);
  const drawings: Snapshot['drawings'] = {};
  for (const sym of [...symbols].sort()) {
    const items = loadDrawings(store, sym);
    let at = meta.drawings[sym];
    if (at === undefined) {
      if (items.length === 0) continue; // sin datos y sin marca: nada que sincronizar
      at = now;
      meta.drawings[sym] = at;
      dirty = true;
    }
    drawings[sym] = { updatedAt: at, value: items };
  }

  if (dirty) saveMeta(store, meta);
  return { version: SNAPSHOT_VERSION, settings: { updatedAt: meta.settings, value: settings }, drawings };
}

/** Gana el más reciente, por ajustes y por símbolo. En empate gana el local. */
export function mergeSnapshots(local: Snapshot, remote: Snapshot): Snapshot {
  const settings = remote.settings.updatedAt > local.settings.updatedAt ? remote.settings : local.settings;
  const drawings = { ...local.drawings };
  for (const [sym, r] of Object.entries(remote.drawings)) {
    const l = drawings[sym];
    if (!l || r.updatedAt > l.updatedAt) drawings[sym] = r;
  }
  return { version: SNAPSHOT_VERSION, settings, drawings };
}

const BASE_KEY = 'kairos:sync-base';

/** Guarda los ajustes que se acaban de subir: la base para saber qué cambió cada lado. */
export function saveSyncBase(store: KV, file: string, settings: Stamped<Settings>): void {
  try {
    store.setItem(BASE_KEY, JSON.stringify({ file, ...settings }));
  } catch {
    /* sin base se fusiona como la primera vez */
  }
}

/** La base solo vale para el fichero del que salió (otra cuenta de Google tiene otro). */
function loadSyncBase(store: KV, file: string | null): Stamped<Settings> | undefined {
  try {
    const p = JSON.parse(store.getItem(BASE_KEY) ?? 'null') as { file?: unknown; updatedAt?: unknown; value?: unknown } | null;
    return p && p.file === file && isTime(p.updatedAt) ? { updatedAt: p.updatedAt, value: sanitize(p.value) } : undefined;
  } catch {
    return undefined;
  }
}

/** Altas y bajas de los dos lados respecto a la base, con el orden del más reciente. */
function mergeList(base: string[], newer: string[], older: string[]): string[] {
  const keep = (x: string) => (base.includes(x) ? newer.includes(x) && older.includes(x) : true);
  return [...new Set([...newer, ...older])].filter(keep);
}

/** Fusión de ajustes campo a campo. Sin base solo se unen las listas; el resto, gana el más reciente. */
function mergeSettings(base: Stamped<Settings> | undefined, local: Stamped<Settings>, remote: Stamped<Settings>, now: number): Stamped<Settings> {
  // Unos ajustes sin tocar (marca 0) no aportan nada.
  if (local.updatedAt === 0 || remote.updatedAt === 0) return remote.updatedAt > local.updatedAt ? remote : local;
  // Una copia anterior a lo último subido es que alguien la pisó: lo que le falta no son bajas.
  if (base && remote.updatedAt < base.updatedAt) return local;
  const [newer, older] = remote.updatedAt > local.updatedAt ? [remote, local] : [local, remote];
  const pick = <T>(b: T | undefined, n: T, o: T): T => (b !== undefined && JSON.stringify(n) === JSON.stringify(b) ? o : n);
  const b = base?.value;
  const n = newer.value;
  const o = older.value;
  const indicators = { ...n.indicators };
  for (const k of Object.keys(indicators) as (keyof Settings['indicators'])[]) {
    indicators[k] = pick(b?.indicators[k], n.indicators[k], o.indicators[k]);
  }
  const value = sanitize({
    ...n,
    indicators,
    watchlist: mergeList(b?.watchlist ?? [], n.watchlist, o.watchlist),
    chartType: pick(b?.chartType, n.chartType, o.chartType),
    stockCurrency: pick(b?.stockCurrency, n.stockCurrency, o.stockCurrency),
    screenerColumns: pick(b?.screenerColumns, n.screenerColumns, o.screenerColumns),
  });
  // Si la fusión no coincide con el más reciente, es una edición nueva.
  return { updatedAt: edited(value) === edited(n) ? newer.updatedAt : Math.max(now, newer.updatedAt), value };
}

/**
 * Fusiona lo local con las copias remotas. Una lista local sin marca no se sabe si es más
 * nueva o más vieja que la remota: en vez de elegir una, se unen por id (en empate, la local).
 */
export function mergeWithRemote(store: KV, now: number, copies: Snapshot[], file: string | null = null): Snapshot {
  // Las marcas se leen antes: buildSnapshot fecha lo que no la tiene.
  const stamped = loadMeta(store).drawings;
  const local = buildSnapshot(store, now, copies.flatMap((c) => Object.keys(c.drawings)));
  const merged = copies.reduce(mergeSnapshots, local);
  if (copies.length) {
    const remoteSettings = copies.reduce(mergeSnapshots).settings;
    merged.settings = mergeSettings(loadSyncBase(store, file), local.settings, remoteSettings, now);
  }
  for (const [sym, l] of Object.entries(local.drawings)) {
    if (stamped[sym] !== undefined) continue;
    const [first, ...rest] = copies.filter((c) => c.drawings[sym]);
    if (!first) continue;
    const remote = rest.reduce(mergeSnapshots, first).drawings[sym];
    const ids = new Set(l.value.map((d) => d.id));
    merged.drawings[sym] = {
      updatedAt: Math.max(now, remote.updatedAt),
      value: [...remote.value.filter((d) => !ids.has(d.id)), ...l.value],
    };
  }
  return merged;
}

/**
 * Valida lo que llega de fuera (Drive o un fichero). Devuelve null si no es un snapshot
 * de esta versión; lo que sí lo es se limpia con sanitize e isDrawing.
 */
export function parseSnapshot(raw: unknown): Snapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== SNAPSHOT_VERSION) return null;

  const s = r.settings as Record<string, unknown> | null | undefined;
  if (!s || typeof s !== 'object' || !isTime(s.updatedAt)) return null;
  const settings: Stamped<Settings> = { updatedAt: s.updatedAt, value: sanitize(s.value) };

  const drawings: Snapshot['drawings'] = {};
  if (r.drawings && typeof r.drawings === 'object') {
    for (const [k, v] of Object.entries(r.drawings as Record<string, unknown>)) {
      const e = v as Record<string, unknown> | null;
      if (!isValidSymbol(k) || !e || typeof e !== 'object' || !isTime(e.updatedAt) || !Array.isArray(e.value)) continue;
      drawings[normalizeSymbol(k)] = { updatedAt: e.updatedAt, value: e.value.filter(isDrawing) };
    }
  }
  return { version: SNAPSHOT_VERSION, settings, drawings };
}

const appliedListeners = new Set<() => void>();

/** Avisa en esta pestaña cada vez que se aplica un snapshot. Devuelve la baja. */
export function onSnapshotApplied(listener: () => void): () => void {
  appliedListeners.add(listener);
  return () => void appliedListeners.delete(listener);
}

/** Vuelca un snapshot (normalmente ya fusionado) en el almacenamiento local, con sus marcas. */
export function applySnapshot(store: KV, snap: Snapshot): void {
  // símbolo e intervalos abiertos son de este dispositivo, salvo que esté sin estrenar
  const current = loadSettings(store);
  const untouched = JSON.stringify(current) === JSON.stringify(sanitize(DEFAULT_SETTINGS));
  // Lo que no se pueda escribir conserva su marca anterior (o 0): así lo viejo nunca gana a lo de Drive.
  const before = loadMeta(store);
  const wrote = report('settings', saveSettings(store, untouched ? snap.settings.value : adoptShared(current, snap.settings.value)));
  const meta: Meta = { settings: wrote ? snap.settings.updatedAt : (before.settings ?? 0), drawings: {} };
  for (const [sym, d] of Object.entries(snap.drawings)) {
    meta.drawings[sym] = report(sym, saveDrawings(store, sym, d.value)) ? d.updatedAt : (before.drawings[sym] ?? 0);
  }
  saveMeta(store, meta);
  appliedListeners.forEach((listener) => listener());
}
