import { describe, expect, it } from 'vitest';
import { sparklinePoints } from './sparklinePoints';

describe('sparklinePoints', () => {
  it('pone el mínimo abajo y el máximo arriba', () => {
    expect(sparklinePoints([1, 3, 2], 10, 12)).toBe('0,11 5,1 10,6');
  });

  it('con precio plano dibuja una línea centrada', () => {
    expect(sparklinePoints([5, 5], 10, 12)).toBe('0,6 10,6');
  });

  it('sin dos puntos no dibuja nada', () => {
    expect(sparklinePoints([], 10, 12)).toBe('');
    expect(sparklinePoints([1], 10, 12)).toBe('');
  });
});
