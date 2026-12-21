/** Acciones de EE. UU.: el símbolo lleva prefijo para no confundirlo con un par de Binance. */
export const STOCK_PREFIX = 'US:';

const TICKER_RE = /^[A-Z][A-Z0-9.]{0,9}$/;

export const isStockSymbol = (s: string) => s.startsWith(STOCK_PREFIX) && TICKER_RE.test(s.slice(STOCK_PREFIX.length));

export interface StockMatch {
  symbol: string;
  ticker: string;
  name: string;
}
