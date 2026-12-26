import { describe, expect, it } from 'vitest';
import { axisPrice, exact, fixed, parseNumber, shownSign, signedPct, significant, toneClass } from './format';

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

describe('parseNumber', () => {
  it('entiende los millares con punto y la coma decimal', () => {
    expect(parseNumber('50.000')).toBe(50000);
    expect(parseNumber('1.234.567,5')).toBe(1234567.5);
    expect(parseNumber('0,5')).toBe(0.5);
    expect(parseNumber('0.500')).toBe(0.5);
    expect(parseNumber('2.5')).toBe(2.5);
    expect(parseNumber('60.54')).toBe(60.54);
    expect(parseNumber('61000')).toBe(61000);
  });

  it('rechaza lo que no es un número', () => {
    expect(parseNumber('')).toBeNaN();
    expect(parseNumber('  ')).toBeNaN();
    expect(parseNumber('1.5,3')).toBeNaN();
    expect(parseNumber('abc')).toBeNaN();
    expect(parseNumber('1,2,3')).toBeNaN();
  });

  it('muestra el precio sin perder decimales', () => {
    expect(exact(90000)).toBe('90.000');
    expect(exact(0.00001234)).toBe('0,00001234');
  });
});

describe('variaciones que redondean a cero', () => {
  it('no llevan signo ni color', () => {
    for (const v of [0, -0, 0.001, -0.001]) {
      expect(signedPct(v)).toBe('0,00%');
      expect(toneClass(v)).toBe('');
    }
    expect(signedPct(0.01)).toBe('+0,01%');
    expect(toneClass(-0.01)).toBe('neg');
  });

  it('respeta los decimales que se enseñan', () => {
    expect(shownSign(0.001, 3)).toBe(1);
    expect(signedPct(-0.001, 3)).toBe('-0,001%');
  });
});
