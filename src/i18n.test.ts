import { describe, expect, it } from 'vitest';
import { parseNumber } from './format';
import { pickLang } from './i18n';

describe('pickLang', () => {
  it('respeta lo elegido', () => {
    expect(pickLang('en', 'es-ES')).toBe('en');
    expect(pickLang('es', 'en-US')).toBe('es');
  });

  it('sin elección sigue al sistema', () => {
    expect(pickLang(null, 'es-MX')).toBe('es');
    expect(pickLang(null, 'en-US')).toBe('en');
    expect(pickLang('xx', 'fr-FR')).toBe('en');
  });
});

describe('parseNumber según el idioma', () => {
  it('en inglés la coma agrupa millares', () => {
    expect(parseNumber('50,000', 'en')).toBe(50000);
    expect(parseNumber('50,000.5', 'en')).toBe(50000.5);
    expect(parseNumber('0.5', 'en')).toBe(0.5);
    expect(parseNumber('0,5', 'en')).toBe(0.5);
  });

  it('en español el punto agrupa millares', () => {
    expect(parseNumber('50.000', 'es')).toBe(50000);
    expect(parseNumber('50.000,5', 'es')).toBe(50000.5);
  });
});
