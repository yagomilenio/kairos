import { describe, expect, it } from 'vitest';
import {
  distToRect,
  hitAnchor,
  hitTest,
  moveAnchor,
  pointInRect,
  selectionAt,
  translateDrawing,
  type Projector,
} from './drawing-edit';
import { isDrawing, loadDrawings, newDrawing, saveDrawings, type Anchor, type Drawing, type KV } from './drawings';

/** Proyección lineal: x = t, y = 1000 - p. `A(x, y)` crea el ancla que cae en ese píxel. */
const proj: Projector = {
  toPx: (a) => ({ x: a.t, y: 1000 - a.p }),
  priceToY: (p) => 1000 - p,
};
const A = (x: number, y: number): Anchor => ({ t: x, p: 1000 - y });
const mk = (id: string, kind: Drawing['kind'], ...pts: Anchor[]): Drawing => ({ ...newDrawing(kind, pts), id });
const pt = (x: number, y: number) => ({ x, y });

describe('pointInRect / distToRect', () => {
  const a = pt(100, 100);
  const b = pt(200, 200);
  it('dentro y sobre el borde', () => {
    expect(pointInRect(pt(150, 150), a, b)).toBe(true);
    expect(pointInRect(pt(100, 150), a, b)).toBe(true);
    expect(pointInRect(pt(200, 200), a, b)).toBe(true);
  });
  it('fuera sin tolerancia', () => {
    expect(pointInRect(pt(99, 150), a, b)).toBe(false);
    expect(pointInRect(pt(150, 201), a, b)).toBe(false);
  });
  it('con tolerancia, incluida la justa', () => {
    expect(pointInRect(pt(94, 150), a, b, 6)).toBe(true);
    expect(pointInRect(pt(93.9, 150), a, b, 6)).toBe(false);
  });
  it('en las esquinas la tolerancia es radial', () => {
    expect(distToRect(pt(203, 204), a, b)).toBe(5);
    expect(pointInRect(pt(205, 205), a, b, 6)).toBe(false);
  });
  it('no depende del orden de las esquinas', () => {
    expect(pointInRect(pt(150, 150), b, a)).toBe(true);
    expect(pointInRect(pt(150, 150), pt(100, 200), pt(200, 100))).toBe(true);
  });
});

describe('hitTest por tipo de dibujo', () => {
  it('trend: segmento con tolerancia exacta y sin extenderse', () => {
    const d = mk('t', 'trend', A(0, 0), A(100, 0));
    expect(hitTest([d], pt(50, 6), proj, 6)).toBe('t');
    expect(hitTest([d], pt(50, 6.01), proj, 6)).toBeNull();
    expect(hitTest([d], pt(150, 0), proj, 6)).toBeNull();
  });
  it('ray: se extiende más allá del segundo punto pero no por detrás del primero', () => {
    const d = mk('r', 'ray', A(0, 0), A(100, 0));
    expect(hitTest([d], pt(500, 3), proj, 6)).toBe('r');
    expect(hitTest([d], pt(-10, 0), proj, 6)).toBeNull();
  });
  it('hline y vline: solo cuenta una coordenada', () => {
    const h = mk('h', 'hline', A(0, 200));
    const v = mk('v', 'vline', A(300, 0));
    expect(hitTest([h], pt(999, 205), proj, 6)).toBe('h');
    expect(hitTest([h], pt(999, 207), proj, 6)).toBeNull();
    expect(hitTest([v], pt(304, 999), proj, 6)).toBe('v');
    expect(hitTest([v], pt(307, 999), proj, 6)).toBeNull();
  });
  it('rect: se selecciona por dentro, por el borde y con tolerancia', () => {
    const d = mk('q', 'rect', A(100, 100), A(200, 200));
    expect(hitTest([d], pt(150, 150), proj, 6)).toBe('q');
    expect(hitTest([d], pt(150, 205), proj, 6)).toBe('q');
    expect(hitTest([d], pt(150, 215), proj, 6)).toBeNull();
  });
  it('fib: solo sobre los niveles y dentro de su rango horizontal', () => {
    const d = mk('f', 'fib', A(100, 100), A(200, 200));
    expect(hitTest([d], pt(150, 153), proj, 6)).toBe('f'); // nivel 0.5 en y=150
    expect(hitTest([d], pt(150, 111), proj, 6)).toBeNull(); // entre 0 (y=100) y 0.236 (y=123.6)
    expect(hitTest([d], pt(250, 150), proj, 6)).toBeNull();
  });
  it('text: usa el ancho medido si se proporciona', () => {
    const d = { ...mk('x', 'text', A(100, 100)), text: 'Hola' };
    const narrow: Projector = { ...proj, textWidth: () => 40 };
    expect(hitTest([d], pt(120, 95), narrow, 6)).toBe('x');
    expect(hitTest([d], pt(150, 95), narrow, 6)).toBeNull();
    expect(hitTest([d], pt(144, 95), narrow, 6)).toBe('x');
    // sin medida se estima 7 px por carácter
    expect(hitTest([d], pt(125, 95), proj, 0)).toBe('x');
    expect(hitTest([d], pt(135, 95), proj, 0)).toBeNull();
  });
  it('ignora dibujos que no se pueden proyectar', () => {
    const d = mk('n', 'hline', A(0, 200));
    const none: Projector = { ...proj, toPx: () => null };
    expect(hitTest([d], pt(0, 200), none, 6)).toBeNull();
  });
  it('sin dibujos o lejos de todo devuelve null', () => {
    expect(hitTest([], pt(0, 0), proj)).toBeNull();
    expect(hitTest([mk('h', 'hline', A(0, 200))], pt(0, 500), proj)).toBeNull();
  });
});

describe('dibujos solapados', () => {
  const low = mk('low', 'hline', A(0, 200));
  const top = mk('top', 'hline', A(0, 202));
  it('gana el de arriba (el último de la lista)', () => {
    expect(hitTest([low, top], pt(0, 201), proj, 6)).toBe('top');
    expect(hitTest([top, low], pt(0, 201), proj, 6)).toBe('low');
  });
  it('si el de arriba queda fuera de tolerancia, se elige el de debajo', () => {
    const far = mk('far', 'hline', A(0, 300));
    expect(hitTest([low, far], pt(0, 201), proj, 6)).toBe('low');
  });
  it('un dibujo de línea posterior gana a un rectángulo anterior', () => {
    const rect = mk('rect', 'rect', A(100, 100), A(300, 300));
    const line = mk('line', 'hline', A(0, 200));
    expect(hitTest([rect, line], pt(200, 200), proj, 6)).toBe('line');
    expect(hitTest([line, rect], pt(200, 200), proj, 6)).toBe('rect');
  });
});

describe('hitAnchor', () => {
  const d = mk('t', 'trend', A(100, 100), A(110, 100));
  it('devuelve el anclaje más cercano dentro de la tolerancia', () => {
    expect(hitAnchor(d, pt(101, 102), proj, 8)).toBe(0);
    expect(hitAnchor(d, pt(108, 99), proj, 8)).toBe(1);
    expect(hitAnchor(d, pt(105.5, 100), proj, 8)).toBe(1); // más cerca del segundo
  });
  it('null fuera de la tolerancia', () => {
    expect(hitAnchor(d, pt(100, 120), proj, 8)).toBeNull();
    expect(hitAnchor(d, pt(91.9, 100), proj, 8)).toBeNull();
    expect(hitAnchor(d, pt(92, 100), proj, 8)).toBe(0);
  });
});

describe('translateDrawing', () => {
  const base: Drawing = { ...mk('a', 'trend', { t: 1000, p: 10 }, { t: 2000, p: 20 }), text: 'n' };

  it('desplaza todos los puntos y conserva id, estilo y texto', () => {
    const r = translateDrawing(base, 500, -5);
    expect(r.points).toEqual([
      { t: 1500, p: 5 },
      { t: 2500, p: 15 },
    ]);
    expect(r.id).toBe('a');
    expect(r.kind).toBe('trend');
    expect(r.style).toEqual(base.style);
    expect(r.text).toBe('n');
  });
  it('no muta el original ni comparte referencias', () => {
    const snapshot = structuredClone(base);
    const r = translateDrawing(base, 100, 100);
    expect(base).toEqual(snapshot);
    r.points[0].t = -1;
    r.style.color = '#000';
    expect(base).toEqual(snapshot);
  });
  it('una hline solo se mueve en precio y una vline solo en tiempo', () => {
    expect(translateDrawing(mk('h', 'hline', { t: 5, p: 5 }), 100, 7).points).toEqual([{ t: 5, p: 12 }]);
    expect(translateDrawing(mk('v', 'vline', { t: 5, p: 5 }), 100, 7).points).toEqual([{ t: 105, p: 5 }]);
  });
  it('deltas no finitos dejan los datos intactos', () => {
    for (const [dt, dp] of [
      [NaN, 1],
      [1, Infinity],
      [-Infinity, NaN],
    ]) {
      expect(translateDrawing(base, dt, dp)).toEqual(base);
    }
  });
  it('arrastrar sobre el original no acumula error', () => {
    // el gráfico parte siempre del original: el resultado final solo depende del delta final
    const steps = [3, 17, -4, 250, 1];
    let last = base;
    for (const s of steps) last = translateDrawing(base, s, s / 2);
    expect(last).toEqual(translateDrawing(base, 1, 0.5));
  });
});

describe('moveAnchor', () => {
  const base = mk('a', 'rect', { t: 1000, p: 10 }, { t: 2000, p: 20 });

  it('mueve solo el anclaje indicado', () => {
    const r = moveAnchor(base, 1, { t: 3000, p: 30 });
    expect(r.points).toEqual([
      { t: 1000, p: 10 },
      { t: 3000, p: 30 },
    ]);
  });
  it('no muta el original', () => {
    const snapshot = structuredClone(base);
    moveAnchor(base, 0, { t: 1, p: 1 });
    expect(base).toEqual(snapshot);
  });
  it('índice inválido o destino no finito: sin cambios', () => {
    for (const r of [
      moveAnchor(base, 2, { t: 1, p: 1 }),
      moveAnchor(base, -1, { t: 1, p: 1 }),
      moveAnchor(base, 0.5, { t: 1, p: 1 }),
      moveAnchor(base, 0, { t: NaN, p: 1 }),
      moveAnchor(base, 0, { t: 1, p: Infinity }),
    ]) {
      expect(r).toEqual(base);
    }
  });
  it('hline conserva el tiempo y vline el precio', () => {
    expect(moveAnchor(mk('h', 'hline', { t: 5, p: 5 }), 0, { t: 99, p: 8 }).points).toEqual([{ t: 5, p: 8 }]);
    expect(moveAnchor(mk('v', 'vline', { t: 5, p: 5 }), 0, { t: 99, p: 8 }).points).toEqual([{ t: 99, p: 5 }]);
  });
});

describe('editar no corrompe lo persistido', () => {
  const mem = (): KV & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    };
  };

  const set = (): Drawing[] => [
    mk('a', 'trend', { t: 1000, p: 10 }, { t: 2000, p: 20 }),
    mk('b', 'hline', { t: 1500, p: 15 }),
    { ...mk('c', 'text', { t: 1200, p: 12 }), text: 'hola' },
    mk('d', 'fib', { t: 1000, p: 10 }, { t: 3000, p: 30 }),
  ];

  it('los dibujos editados siguen siendo válidos y sobreviven a guardar/cargar', () => {
    const s = mem();
    const before = set();
    const edited = before.map((d) => {
      const moved = translateDrawing(d, 777, 3.5);
      return d.points.length === 2 ? moveAnchor(moved, 1, { t: 9999, p: 99 }) : moved;
    });
    expect(edited.every(isDrawing)).toBe(true);
    saveDrawings(s, 'BTCUSDT', edited);
    expect(loadDrawings(s, 'BTCUSDT')).toEqual(edited);
    expect(edited.map((d) => d.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(edited[2].text).toBe('hola');
  });

  it('un intento de edición inválido no descarta el dibujo al recargar', () => {
    const s = mem();
    const before = set();
    const edited = before.map((d) => moveAnchor(translateDrawing(d, NaN, 1), 0, { t: Infinity, p: NaN }));
    saveDrawings(s, 'BTCUSDT', edited);
    expect(loadDrawings(s, 'BTCUSDT')).toEqual(before);
  });

  it('editar uno deja intactos a los demás', () => {
    const before = set();
    const snapshot = structuredClone(before);
    const after = before.map((d) => (d.id === 'a' ? translateDrawing(d, 10, 10) : d));
    expect(after.slice(1)).toEqual(snapshot.slice(1));
    expect(before).toEqual(snapshot);
  });
});

describe('selectionAt', () => {
  const d = mk('t', 'trend', A(100, 100), A(200, 100));

  it('un toque junto a un anclaje no deselecciona el dibujo seleccionado', () => {
    expect(selectionAt([d], 't', pt(82, 100), proj, true)).toBe('t');
  });
  it('sin selección previa, o con ratón, los anclajes no amplían la zona', () => {
    expect(selectionAt([d], null, pt(82, 100), proj, true)).toBeNull();
    expect(selectionAt([d], 't', pt(82, 100), proj, false)).toBeNull();
  });
});
