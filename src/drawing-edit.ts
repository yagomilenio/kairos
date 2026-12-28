import { tr } from './i18n';
import { distToSegment, fibPrices, type Anchor, type Drawing, type Pt } from './drawings';

/**
 * Conversión ancla -> píxel que necesita el hit-testing. La implementa el
 * gráfico real; los tests usan una proyección lineal.
 */
export interface Projector {
  toPx(a: Anchor): Pt | null;
  priceToY(price: number): number | null;
  /** Ancho en píxeles de un texto dibujado; si falta se estima. */
  textWidth?(text: string): number;
}

/** Tolerancia (px) para seleccionar un dibujo. */
export const HIT_TOLERANCE_PX = 6;
/** Tolerancia (px) para agarrar un anclaje del dibujo seleccionado. */
export const ANCHOR_TOLERANCE_PX = 8;
/** Con el dedo se apunta peor que con el ratón. */
export const TOUCH_HIT_TOLERANCE_PX = 16;
export const TOUCH_ANCHOR_TOLERANCE_PX = 20;

const TEXT_ASCENT = 14;
const TEXT_DESCENT = 4;
const TEXT_CHAR_PX = 7;

/** Distancia de `p` al rectángulo de esquinas a y b (0 si está dentro). */
export function distToRect(p: Pt, a: Pt, b: Pt): number {
  const dx = Math.max(Math.min(a.x, b.x) - p.x, 0, p.x - Math.max(a.x, b.x));
  const dy = Math.max(Math.min(a.y, b.y) - p.y, 0, p.y - Math.max(a.y, b.y));
  return Math.hypot(dx, dy);
}

/** ¿Está `p` dentro del rectángulo a-b (o a menos de `tol` px de él)? */
export function pointInRect(p: Pt, a: Pt, b: Pt, tol = 0): boolean {
  return distToRect(p, a, b) <= tol;
}

/**
 * Distancia en píxeles de `pt` al dibujo (0 si cae dentro de un rectángulo o
 * del cuadro de un texto). Infinity si el dibujo no se puede proyectar.
 */
export function distToDrawing(d: Drawing, pt: Pt, proj: Projector): number {
  const pts = d.points.map((a) => proj.toPx(a));
  if (pts.some((q) => q === null)) return Infinity;
  const P = pts as Pt[];
  switch (d.kind) {
    case 'trend':
    case 'arrow':
      return distToSegment(pt, P[0], P[1]);
    case 'extended':
      return Math.min(distToSegment(pt, P[0], P[1], true), distToSegment(pt, P[1], P[0], true));
    case 'measure':
      return distToRect(pt, P[0], P[1]);
    case 'ray':
      return distToSegment(pt, P[0], P[1], true);
    case 'hline':
      return Math.abs(pt.y - P[0].y);
    case 'vline':
      return Math.abs(pt.x - P[0].x);
    case 'rect':
      return distToRect(pt, P[0], P[1]);
    case 'fib': {
      const x0 = Math.min(P[0].x, P[1].x);
      const x1 = Math.max(P[0].x, P[1].x);
      let best = Infinity;
      for (const { price } of fibPrices(d.points[0], d.points[1])) {
        const y = proj.priceToY(price);
        if (y === null) continue;
        best = Math.min(best, distToSegment(pt, { x: x0, y }, { x: x1, y }));
      }
      return best;
    }
    case 'text': {
      const txt = d.text ?? tr('Texto', 'Text');
      const w = proj.textWidth ? proj.textWidth(txt) : txt.length * TEXT_CHAR_PX;
      return distToRect(pt, { x: P[0].x - 2, y: P[0].y - TEXT_ASCENT }, { x: P[0].x + w, y: P[0].y + TEXT_DESCENT });
    }
  }
}

/** Id del dibujo bajo `pt`. Con solapes gana el de más arriba (el último de la lista). */
export function hitTest(drawings: Drawing[], pt: Pt, proj: Projector, tol = HIT_TOLERANCE_PX): string | null {
  for (let i = drawings.length - 1; i >= 0; i--) {
    if (distToDrawing(drawings[i], pt, proj) <= tol) return drawings[i].id;
  }
  return null;
}

/** Índice del anclaje de `d` más cercano a `pt` dentro de `tol`, o null. */
export function hitAnchor(d: Drawing, pt: Pt, proj: Projector, tol = ANCHOR_TOLERANCE_PX): number | null {
  let best: number | null = null;
  let bestDist = Infinity;
  d.points.forEach((a, i) => {
    const q = proj.toPx(a);
    if (!q) return;
    const dist = Math.hypot(pt.x - q.x, pt.y - q.y);
    if (dist <= tol && dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  });
  return best;
}

/** Un dedo tiembla al tocar: necesita más recorrido que el ratón para contar como arrastre. */
export const TOUCH_DRAG_THRESHOLD_PX = 10;

/** Selección tras un clic o toque: los anclajes del dibujo ya seleccionado también cuentan, como al pulsar. */
export function selectionAt(drawings: Drawing[], selectedId: string | null, pt: Pt, proj: Projector, touch: boolean): string | null {
  const sel = drawings.find((d) => d.id === selectedId);
  if (sel && hitAnchor(sel, pt, proj, touch ? TOUCH_ANCHOR_TOLERANCE_PX : ANCHOR_TOLERANCE_PX) !== null) return sel.id;
  return hitTest(drawings, pt, proj, touch ? TOUCH_HIT_TOLERANCE_PX : HIT_TOLERANCE_PX);
}

/* ---------- edición en coordenadas (tiempo, precio) ---------- */

const clone = (d: Drawing): Drawing => ({
  ...d,
  points: d.points.map((a) => ({ t: a.t, p: a.p })),
  style: { ...d.style },
});

/**
 * Copia de `d` desplazada `dt` ms y `dp` de precio. No muta el original.
 * Una línea horizontal solo se mueve en precio y una vertical solo en tiempo.
 * Si algún delta no es finito devuelve una copia sin cambios.
 */
export function translateDrawing(d: Drawing, dt: number, dp: number): Drawing {
  const out = clone(d);
  if (!Number.isFinite(dt) || !Number.isFinite(dp)) return out;
  const kt = d.kind === 'hline' ? 0 : dt;
  const kp = d.kind === 'vline' ? 0 : dp;
  out.points = d.points.map((a) => ({ t: a.t + kt, p: a.p + kp }));
  return out;
}

/**
 * Copia de `d` con el anclaje `index` llevado a `to`. No muta el original.
 * Índice fuera de rango o destino no finito: copia sin cambios. En hline
 * se conserva el tiempo y en vline el precio.
 */
export function moveAnchor(d: Drawing, index: number, to: Anchor): Drawing {
  const out = clone(d);
  if (!Number.isInteger(index) || index < 0 || index >= d.points.length) return out;
  if (!Number.isFinite(to.t) || !Number.isFinite(to.p)) return out;
  const cur = d.points[index];
  out.points[index] = {
    t: d.kind === 'hline' ? cur.t : to.t,
    p: d.kind === 'vline' ? cur.p : to.p,
  };
  return out;
}
