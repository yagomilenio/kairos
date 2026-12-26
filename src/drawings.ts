import { fixed } from './format';
export type DrawingKind = 'trend' | 'ray' | 'hline' | 'vline' | 'rect' | 'fib' | 'text' | 'extended' | 'arrow' | 'measure';

/** Punto anclado a tiempo (ms del open de una barra, o cualquier instante) y precio. */
export interface Anchor {
  t: number;
  p: number;
}

export interface DrawingStyle {
  color: string;
  width: number;
}

export interface Drawing {
  id: string;
  kind: DrawingKind;
  points: Anchor[];
  style: DrawingStyle;
  text?: string;
}

/** Número de puntos que necesita cada herramienta para quedar definida. */
export const POINTS_NEEDED: Record<DrawingKind, number> = {
  trend: 2,
  ray: 2,
  hline: 1,
  vline: 1,
  rect: 2,
  fib: 2,
  text: 1,
  extended: 2,
  arrow: 2,
  measure: 2,
};

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

export function newDrawing(kind: DrawingKind, points: Anchor[], style?: Partial<DrawingStyle>): Drawing {
  return {
    id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    kind,
    points,
    style: { color: '#2962ff', width: 1.5, ...style },
  };
}

/* ---------- mapeo tiempo <-> índice de barra ---------- */

/**
 * Índice de barra fraccionario para el instante `t`.
 * Entre dos barras interpola por sus tiempos de apertura; fuera de los
 * extremos cuenta tamaños de barra (`iv` ms) para que un dibujo pueda
 * quedar en el futuro o antes del primer dato.
 */
export function timeToIndex(times: number[], iv: number, t: number): number {
  const n = times.length;
  if (n === 0) return 0;
  if (t <= times[0]) return (t - times[0]) / iv;
  if (t >= times[n - 1]) return n - 1 + (t - times[n - 1]) / iv;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const span = times[hi] - times[lo];
  return lo + (span === 0 ? 0 : (t - times[lo]) / span);
}

/** Inversa de `timeToIndex`. */
export function indexToTime(times: number[], iv: number, idx: number): number {
  const n = times.length;
  if (n === 0) return 0;
  if (idx <= 0) return times[0] + idx * iv;
  if (idx >= n - 1) return times[n - 1] + (idx - (n - 1)) * iv;
  const lo = Math.floor(idx);
  return times[lo] + (idx - lo) * (times[lo + 1] - times[lo]);
}

/* ---------- geometría de hit-testing ---------- */

export interface Pt {
  x: number;
  y: number;
}

/** Distancia de `p` al segmento a-b (o a la semirrecta desde a si `ray`). */
export function distToSegment(p: Pt, a: Pt, b: Pt, ray = false): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = ray ? Math.max(0, t) : Math.min(1, Math.max(0, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Variación de `a` a `b`: diferencia de precio y porcentaje sobre `a`. */
export function measureLabel(a: Anchor, b: Anchor): string {
  const diff = b.p - a.p;
  const sign = diff > 0 ? '+' : '';
  const pct = a.p === 0 ? '' : ` (${sign}${fixed((diff / a.p) * 100, 2)}%)`;
  return `${sign}${fixed(diff, 2)}${pct}`;
}

/** Precio de cada nivel de Fibonacci entre dos anclas (0 en la primera, 1 en la segunda). */
export function fibPrices(a: Anchor, b: Anchor): { level: number; price: number }[] {
  return FIB_LEVELS.map((level) => ({ level, price: a.p + (b.p - a.p) * level }));
}

/* ---------- historial deshacer / rehacer ---------- */

/**
 * Instantáneas completas de la lista de dibujos. `remember(key)` fusiona
 * ediciones consecutivas con la misma clave en un solo paso (p. ej. arrastrar
 * un color) y cualquier cambio nuevo vacía la pila de rehacer.
 */
export class History {
  private undoStack: Drawing[][] = [];
  private redoStack: Drawing[][] = [];
  private lastKey = '';

  constructor(private readonly depth = 100) {}

  /** Guarda `current` (el estado ANTES del cambio). */
  remember(current: Drawing[], key = ''): void {
    if (key !== '' && key === this.lastKey) return;
    this.lastKey = key;
    this.undoStack.push(structuredClone(current));
    if (this.undoStack.length > this.depth) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Rompe la fusión de claves (p. ej. al soltar el ratón). */
  breakMerge(): void {
    this.lastKey = '';
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(current: Drawing[]): Drawing[] | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(structuredClone(current));
    this.lastKey = '';
    return prev;
  }

  redo(current: Drawing[]): Drawing[] | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(structuredClone(current));
    this.lastKey = '';
    return next;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.lastKey = '';
  }
}

/* ---------- persistencia por símbolo ---------- */

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export const drawingsKey = (symbol: string) => `kairos:drawings:${symbol.toUpperCase()}`;

export function isDrawing(x: unknown): x is Drawing {
  const d = x as Drawing;
  return (
    !!d &&
    typeof d.id === 'string' &&
    typeof d.kind === 'string' &&
    d.kind in POINTS_NEEDED &&
    Array.isArray(d.points) &&
    d.points.length === POINTS_NEEDED[d.kind] &&
    d.points.every((p) => Number.isFinite(p?.t) && Number.isFinite(p?.p)) &&
    !!d.style &&
    typeof d.style.color === 'string' &&
    Number.isFinite(d.style.width) &&
    d.style.width > 0 &&
    (d.text === undefined || typeof d.text === 'string')
  );
}

/** Devuelve false si no se ha podido escribir: entonces sigue lo anterior. */
export function saveDrawings(store: KV, symbol: string, drawings: Drawing[]): boolean {
  try {
    if (drawings.length === 0) store.removeItem(drawingsKey(symbol));
    else store.setItem(drawingsKey(symbol), JSON.stringify(drawings));
    return true;
  } catch {
    return false; // cuota llena o almacenamiento bloqueado
  }
}

export function loadDrawings(store: KV, symbol: string): Drawing[] {
  try {
    const raw = store.getItem(drawingsKey(symbol));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isDrawing) : [];
  } catch {
    return [];
  }
}
