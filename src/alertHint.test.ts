import { describe, expect, it } from 'vitest';
import { alertHint } from './alertHint';
import { parseNumber } from './format';

const hint = (text: string, price: number | null = 50_000) => alertHint(text, parseNumber(text, 'es'), price);

describe('alertHint', () => {
  it('sin texto no dice nada', () => {
    expect(hint('  ')).toBeNull();
  });

  it('anuncia dirección y distancia en %', () => {
    expect(hint('60000')).toEqual({ error: false, text: 'Avisará si sube hasta 60.000 (+20,00%)' });
    expect(hint('45000')).toEqual({ error: false, text: 'Avisará si baja hasta 45.000 (-10,00%)' });
  });

  it('en español 60,000 es 60 y se ve antes de crear', () => {
    expect(hint('60,000')).toEqual({ error: false, text: 'Avisará si baja hasta 60 (-99,88%)' });
  });

  it.each([
    ['$60000', 'símbolo de moneda'],
    ['60000 €', 'símbolo de moneda'],
    ['60 000', 'espacios'],
    ['60k', 'cifra completa'],
    ['1,5M', 'cifra completa'],
    ['abc', 'No es un número'],
    ['0', 'mayor que cero'],
    ['-5', 'mayor que cero'],
    ['50000', 'precio actual'],
  ])('explica por qué %s no vale', (text, reason) => {
    const h = hint(text);
    expect(h?.error).toBe(true);
    expect(h?.text).toContain(reason);
  });

  it('sin precio explica que hay que esperar', () => {
    expect(hint('60000', null)?.text).toContain('Esperando');
  });
});
