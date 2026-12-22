import { isStockSymbol } from './stockSymbol';
import { describe, expect, it } from 'vitest';
import { parseSeries, parseStockSearch, seriesUrl } from './twelvedata';

describe('twelvedata', () => {
  it('reconoce símbolos de acciones, incluidos los de una letra y con punto', () => {
    expect(isStockSymbol('US:F')).toBe(true);
    expect(isStockSymbol('US:BRK.B')).toBe(true);
    expect(isStockSymbol('BTCUSDT')).toBe(false);
    expect(isStockSymbol('US:')).toBe(false);
  });

  it('se queda solo con las cotizaciones de EE. UU.', () => {
    const row = { symbol: 'AAPL', instrument_name: 'Apple Inc.', exchange: 'NASDAQ', country: 'United States' };
    const found = parseStockSearch({ data: [row, { ...row, exchange: 'BMV', country: 'Mexico' }] });
    expect(found).toEqual([{ symbol: 'US:AAPL', ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' }]);
  });

  it('ordena las velas de antigua a nueva y lee las horas como UTC', () => {
    const v = { open: '1', high: '2', low: '0.5', close: '1.5', volume: '10' };
    const candles = parseSeries({
      status: 'ok',
      values: [
        { ...v, datetime: '2026-12-21 15:30:00' },
        { ...v, datetime: '2026-12-21 14:30:00' },
      ],
    });
    expect(candles.map((c) => c.time)).toEqual([Date.UTC(2026, 11, 21, 14, 30), Date.UTC(2026, 11, 21, 15, 30)]);
    expect(candles[0].volume).toBe(10);
  });

  it('convierte los errores del cuerpo en mensajes', () => {
    expect(() => parseSeries({ status: 'error', code: 401 })).toThrow('Clave');
    expect(() => parseSeries({ status: 'error', code: 429 })).toThrow('Límite');
  });

  it('pide el ticker sin prefijo, en UTC', () => {
    const url = new URL(seriesUrl('US:AAPL', '1d', 'k'));
    expect(url.searchParams.get('symbol')).toBe('AAPL');
    expect(url.searchParams.get('interval')).toBe('1day');
    expect(url.searchParams.get('timezone')).toBe('UTC');
  });
});
