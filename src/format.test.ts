import { describe, expect, it } from 'vitest';
import { axisPrice, fixed, significant } from './format';

describe('formato es-ES', () => {
  it('usa coma decimal y punto de millares', () => {
    expect(fixed(47082.012, 2)).toBe('47.082,01');
    expect(significant(0.00012345, 4)).toBe('0,0001235');
  });

  it('formatea el eje de precios', () => {
    expect(axisPrice(96500)).toBe('96.500,00');
    expect(axisPrice(0)).toBe('0,00');
    expect(axisPrice(0.5)).toBe('0,50');
    expect(axisPrice(2_500_000)).toBe('2,50M');
    expect(axisPrice(-3_000_000_000)).toBe('-3,00B');
  });
});
