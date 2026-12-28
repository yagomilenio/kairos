import { describe, expect, it } from 'vitest';
import {
  distToSegment,
  fibPrices,
  History,
  indexToTime,
  isDrawing,
  loadDrawings,
  newDrawing,
  saveDrawings,
  timeToIndex,
  type Drawing,
  type KV,
} from './drawings';

const times = [1000, 2000, 3000, 5000]; // hueco entre 3000 y 5000
const IV = 1000;

describe('timeToIndex / indexToTime', () => {
  it('es exacto sobre una barra', () => {
    expect(timeToIndex(times, IV, 2000)).toBe(1);
  });
  it('interpola entre barras, también con huecos', () => {
    expect(timeToIndex(times, IV, 1500)).toBeCloseTo(0.5);
    expect(timeToIndex(times, IV, 4000)).toBeCloseTo(2.5);
  });
  it('cuenta tamaños de barra fuera de los extremos', () => {
    expect(timeToIndex(times, IV, 0)).toBe(-1);
    expect(timeToIndex(times, IV, 7000)).toBe(5);
  });
  it('la inversa devuelve el mismo instante', () => {
    for (const t of [0, 1000, 1500, 2999, 4000, 5000, 9000]) {
      expect(indexToTime(times, IV, timeToIndex(times, IV, t))).toBeCloseTo(t);
    }
  });
  it('no rompe sin datos', () => {
    expect(timeToIndex([], IV, 123)).toBe(0);
  });
});

describe('distToSegment', () => {
  it('mide al segmento y a la semirrecta', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    expect(distToSegment({ x: 5, y: 3 }, a, b)).toBe(3);
    expect(distToSegment({ x: 20, y: 0 }, a, b)).toBe(10);
    expect(distToSegment({ x: 20, y: 0 }, a, b, true)).toBe(0);
    expect(distToSegment({ x: -5, y: 0 }, a, b, true)).toBe(5);
  });
});

describe('fibPrices', () => {
  it('interpola de la primera a la segunda ancla', () => {
    const r = fibPrices({ t: 0, p: 100 }, { t: 1, p: 200 });
    expect(r[0]).toEqual({ level: 0, price: 100 });
    expect(r.find((x) => x.level === 0.5)?.price).toBe(150);
    expect(r[r.length - 1].price).toBe(200);
  });
});

describe('History', () => {
  const d = (n: number): Drawing[] =>
    Array.from({ length: n }, (_, i) => ({ ...newDrawing('hline', [{ t: i, p: i }]), id: `x${i}` }));

  it('deshace y rehace', () => {
    const h = new History();
    let cur = d(0);
    h.remember(cur);
    cur = d(1);
    h.remember(cur);
    cur = d(2);
    cur = h.undo(cur)!;
    expect(cur).toHaveLength(1);
    cur = h.undo(cur)!;
    expect(cur).toHaveLength(0);
    expect(h.undo(cur)).toBeNull();
    cur = h.redo(cur)!;
    expect(cur).toHaveLength(1);
  });

  it('fusiona ediciones con la misma clave en un solo paso', () => {
    const h = new History();
    h.remember(d(1), 'color');
    h.remember(d(1), 'color');
    h.remember(d(1), 'color');
    expect(h.undo(d(1))).not.toBeNull();
    expect(h.canUndo()).toBe(false);
  });

  it('un cambio nuevo vacía rehacer', () => {
    const h = new History();
    h.remember(d(0));
    h.undo(d(1));
    expect(h.canRedo()).toBe(true);
    h.remember(d(0));
    expect(h.canRedo()).toBe(false);
  });

  it('respeta el límite de profundidad', () => {
    const h = new History(3);
    for (let i = 0; i < 10; i++) h.remember(d(i));
    let n = 0;
    let cur = d(10);
    while (h.canUndo()) {
      cur = h.undo(cur)!;
      n++;
    }
    expect(n).toBe(3);
  });

  it('guarda copias, no referencias', () => {
    const h = new History();
    const cur = d(1);
    h.remember(cur);
    cur[0].points[0].p = 999;
    expect(h.undo(cur)![0].points[0].p).toBe(0);
  });
});

describe('persistencia', () => {
  const mem = (): KV & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    };
  };

  it('guarda y recupera por símbolo sin mezclar', () => {
    const s = mem();
    const a = newDrawing('trend', [
      { t: 1, p: 1 },
      { t: 2, p: 2 },
    ]);
    saveDrawings(s, 'btcusdt', [a]);
    expect(loadDrawings(s, 'BTCUSDT')).toEqual([a]);
    expect(loadDrawings(s, 'ETHUSDT')).toEqual([]);
  });

  it('descarta entradas corruptas o con el número de puntos incorrecto', () => {
    const s = mem();
    s.setItem(
      'kairos:drawings:BTCUSDT',
      JSON.stringify([
        { id: 'a', kind: 'trend', points: [{ t: 1, p: 1 }], style: { color: '#fff', width: 1 } },
        { id: 'b', kind: 'hline', points: [{ t: 1, p: 5 }], style: { color: '#fff', width: 1 } },
        { id: 'c', kind: 'nope', points: [], style: { color: '#fff', width: 1 } },
      ]),
    );
    expect(loadDrawings(s, 'BTCUSDT').map((x) => x.id)).toEqual(['b']);
    s.setItem('kairos:drawings:BTCUSDT', '{no json');
    expect(loadDrawings(s, 'BTCUSDT')).toEqual([]);
  });

  it('una lista vacía borra la clave', () => {
    const s = mem();
    saveDrawings(s, 'BTCUSDT', [newDrawing('hline', [{ t: 1, p: 1 }])]);
    saveDrawings(s, 'BTCUSDT', []);
    expect(s.data.size).toBe(0);
  });
});

describe('isDrawing: estilo y texto', () => {
  const base = newDrawing('hline', [{ t: 1, p: 2 }]);

  it('acepta un dibujo recién creado, con o sin texto', () => {
    expect(isDrawing(base)).toBe(true);
    expect(isDrawing({ ...base, text: 'nota' })).toBe(true);
  });
  it('rechaza un grosor que no sea un número positivo', () => {
    for (const width of [undefined, '2', NaN, 0, -1]) {
      expect(isDrawing({ ...base, style: { color: '#000', width } })).toBe(false);
    }
  });
  it('rechaza un texto que no sea una cadena', () => {
    expect(isDrawing({ ...base, text: { a: 1 } })).toBe(false);
  });
});
