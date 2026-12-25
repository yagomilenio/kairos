import { describe, expect, it } from 'vitest';
import { errMsg } from './errMsg';

describe('errMsg', () => {
  it('traduce el fallo de red de fetch', () => {
    expect(errMsg(new TypeError('Failed to fetch'))).toBe('Sin conexión. Revisa tu red.');
  });

  it('deja el resto de errores como están', () => {
    expect(errMsg(new Error('Cupo agotado'))).toBe('Cupo agotado');
    expect(errMsg(new TypeError('x is undefined'))).toBe('x is undefined');
    expect(errMsg('texto')).toBe('texto');
  });
});
