import { describe, expect, it } from 'vitest';
import { distToDrawing, type Projector } from './drawing-edit';
import { measureLabel, newDrawing } from './drawings';

const proj: Projector = { toPx: (a) => ({ x: a.t, y: a.p }), priceToY: (p) => p };
const points = [{ t: 100, p: 100 }, { t: 200, p: 100 }];

describe('herramientas nuevas', () => {
  it('la línea extendida se selecciona a ambos lados de sus anclajes', () => {
    const d = newDrawing('extended', points);
    expect(distToDrawing(d, { x: 0, y: 100 }, proj)).toBe(0);
    expect(distToDrawing(d, { x: 400, y: 100 }, proj)).toBe(0);
  });

  it('la flecha termina en sus anclajes', () => {
    expect(distToDrawing(newDrawing('arrow', points), { x: 250, y: 100 }, proj)).toBe(50);
  });

  it('la medición muestra diferencia y porcentaje sobre el primer punto', () => {
    expect(measureLabel({ t: 0, p: 200 }, { t: 1, p: 250 })).toBe('+50.00 (+25.00%)');
    expect(measureLabel({ t: 0, p: 200 }, { t: 1, p: 150 })).toBe('-50.00 (-25.00%)');
  });
});
