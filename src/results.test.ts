import { describe, expect, it } from 'vitest';
import { combineStocks, findStocks, mergeResults, POPULAR_STOCKS } from './results';
import { isStockSymbol } from './stockSymbol';

const btc = { symbol: 'BTCUSDT', base: 'BTC', quote: 'USDT', price: 1, changePct: 0, quoteVolume: 1 };

describe('buscador de acciones', () => {
  it('pone las criptos primero si no hay ticker exacto', () => {
    expect(mergeResults([btc], POPULAR_STOCKS, '')[0].symbol).toBe('BTCUSDT');
  });
  it('pone la acción primero con su ticker exacto', () => {
    expect(mergeResults([btc], findStocks('aapl', true), 'aapl')[0].symbol).toBe('US:AAPL');
  });
  it('busca por nombre', () => {
    expect(findStocks('tes', false).map((s) => s.ticker)).toEqual(['TSLA']);
  });
  it('ofrece un ticker fuera de la lista, detrás de las criptos', () => {
    expect(mergeResults([btc], findStocks('btc', true), 'btc').map((m) => m.symbol)).toEqual(['BTCUSDT', 'US:BTC']);
    expect(findStocks('btc', false)).toEqual([]);
  });
  it('reconoce símbolos de acciones, incluidos los de una letra y con punto', () => {
    expect(isStockSymbol('US:F')).toBe(true);
    expect(isStockSymbol('US:BRK.B')).toBe(true);
    expect(isStockSymbol('BTCUSDT')).toBe(false);
    expect(isStockSymbol('US:')).toBe(false);
  });
});

describe('búsqueda por nombre', () => {
  it.each([
    ['coca cola', 'KO'],
    ['google', 'GOOGL'],
    ['disney', 'DIS'],
  ])('encuentra «%s»', (query, ticker) => {
    expect(findStocks(query, true).map((s) => s.ticker)).toContain(ticker);
  });
});

describe('combineStocks', () => {
  it('deja la entrada genérica detrás de lo que devuelve el buscador', () => {
    const found = [{ symbol: 'US:AAPL', ticker: 'AAPL', name: 'Apple Inc.' }];
    expect(combineStocks(findStocks('apple', true), found).map((s) => s.symbol)).toEqual(['US:AAPL', 'US:APPLE']);
  });
});

it('la palabra ETF del nombre solo cuenta si se escribe entera', () => {
  expect(findStocks('et', false).map((s) => s.ticker)).not.toContain('SPY');
  expect(findStocks('etf', false).map((s) => s.ticker)).toContain('SPY');
});
