import { isStockSymbol } from './stockSymbol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStockCandles, parseSeries, parseStockSearch, searchStocks, seriesUrl } from './twelvedata';

describe('twelvedata', () => {
  it('reconoce símbolos de acciones, incluidos los de una letra y con punto', () => {
    expect(isStockSymbol('US:F')).toBe(true);
    expect(isStockSymbol('US:BRK.B')).toBe(true);
    expect(isStockSymbol('BTCUSDT')).toBe(false);
    expect(isStockSymbol('US:')).toBe(false);
    expect(isStockSymbol('CA:FFH')).toBe(true);
    expect(isStockSymbol('CA:')).toBe(false);
  });

  it('se queda con las bolsas de la lista, sin duplicar la línea NEO', () => {
    const row = { symbol: 'AAPL', instrument_name: 'Apple Inc.', exchange: 'NASDAQ', country: 'United States' };
    const ffh = { symbol: 'FFH', instrument_name: 'Fairfax Financial Holdings Limited', exchange: 'TSX', country: 'Canada' };
    const found = parseStockSearch({
      data: [row, { ...row, exchange: 'QE', country: 'Qatar' }, ffh, { ...ffh, exchange: 'NEO' }],
    });
    expect(found).toEqual([
      { symbol: 'US:AAPL', ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' },
      { symbol: 'CA:FFH', ticker: 'FFH', name: 'Fairfax Financial Holdings Limited', exchange: 'TSX' },
    ]);
  });

  it('pone a cada bolsa su prefijo, también con tickers numéricos', () => {
    const row = (symbol: string, exchange: string, country: string) => ({ symbol, exchange, country, instrument_name: 'x' });
    const found = parseStockSearch({
      data: [row('SAN', 'BME', 'Spain'), row('7203', 'JPX', 'Japan'), row('PETR4', 'Bovespa', 'Brazil'), row('0700', 'FSX', 'Germany')],
    });
    expect(found.map((m) => m.symbol)).toEqual(['ES:SAN', 'JP:7203', 'BR:PETR4']);
    const url = new URL(seriesUrl('ES:SAN', '1d', 'k'));
    expect(url.searchParams.get('country')).toBe('Spain');
    expect(url.searchParams.get('exchange')).toBe('BME');
  });

  it('distingue fondos y ETF de las acciones', () => {
    const row = { instrument_name: 'x', exchange: 'NASDAQ', country: 'United States' };
    const found = parseStockSearch({
      data: [
        { ...row, symbol: 'FFHBX', instrument_type: 'Mutual Fund' },
        { ...row, symbol: 'SPY', instrument_type: 'ETF' },
        { ...row, symbol: 'AAPL', instrument_type: 'Common Stock' },
      ],
    });
    expect(found.map((m) => m.kind)).toEqual(['Fondo', 'ETF', undefined]);
  });

  it('avisa si el símbolo no tiene precios', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'ok', values: [] }))));
    await expect(fetchStockCandles('US:FFHBX', '1d', 'clave-sin-precios')).rejects.toThrow('no tiene precios');
    vi.unstubAllGlobals();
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
  });

  it('pide el ticker sin prefijo, en UTC', () => {
    const url = new URL(seriesUrl('US:AAPL', '1d', 'k'));
    expect(url.searchParams.get('symbol')).toBe('AAPL');
    expect(url.searchParams.get('interval')).toBe('1day');
    expect(url.searchParams.get('timezone')).toBe('UTC');
    expect(url.searchParams.get('country')).toBe('United States');
    expect(url.searchParams.has('exchange')).toBe(false);
  });

  it('pide FFH a Toronto, en Canadá, no como acción de EE. UU.', () => {
    const url = new URL(seriesUrl('CA:FFH', '1d', 'k'));
    expect(url.searchParams.get('symbol')).toBe('FFH');
    expect(url.searchParams.get('country')).toBe('Canada');
    expect(url.searchParams.get('exchange')).toBe('TSX');
  });
});

describe('búsqueda con error en el cuerpo y HTTP 200', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('no lo confunde con una búsqueda sin resultados', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify({ status: 'error', code: 429, message: 'límite agotado' }))));
    await expect(searchStocks('AAPL')).rejects.toThrow('límite agotado');
  });
});
