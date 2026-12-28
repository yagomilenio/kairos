import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { errMsg, serverMsg } from './errMsg';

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

describe('serverMsg', () => {
  it('traduce sin perder los datos del mensaje', () => {
    expect(serverMsg('Twelve Data respondió 500', 'en')).toBe('Twelve Data responded 500');
    expect(serverMsg('Máximo de 20 alertas', 'en')).toBe('Maximum of 20 alerts');
    expect(serverMsg('Alpha Vantage no ofrece velas de 5m', 'en')).toBe('Alpha Vantage has no 5m candles');
    expect(serverMsg('Sin cuota de Binance', 'es')).toBe('Sin cuota de Binance');
  });

  it('cubre todos los mensajes del servidor', () => {
    const root = 'services/api/src';
    const files = [...['app.ts', 'alerts.ts', 'limit.ts'], ...readdirSync(`${root}/providers`).filter((f) => !f.includes('.test.')).map((f) => `providers/${f}`)];
    const messages = files.flatMap((f) =>
      [...readFileSync(`${root}/${f}`, 'utf8').matchAll(/(?:ServiceError\('\w+', |\bbad\()(['`])(.*?)\1\)/g)].map((m) => m[2]!.replace(/\$\{[^}]+\}/g, '7')),
    );
    expect(messages.length).toBeGreaterThan(50);
    expect(messages.filter((m) => serverMsg(m, 'en') === m)).toEqual([]);
  });
});
