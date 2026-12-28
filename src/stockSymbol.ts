/** Acciones: el prefijo indica el mercado para no confundirlas con un par de Binance. */
export const STOCK_PREFIX = 'US:';
export const CA_STOCK_PREFIX = 'CA:';

const TICKER_RE = /^[A-Z][A-Z0-9.]{0,9}$/;

export interface StockParts {
  ticker: string;
  country: 'United States' | 'Canada';
  exchange?: 'TSX';
}

/** US:AAPL es EE. UU.; CA:FFH es Toronto (TSX), en dólares canadienses. */
export function stockParts(s: string): StockParts | null {
  if (s.startsWith(STOCK_PREFIX) && TICKER_RE.test(s.slice(STOCK_PREFIX.length)))
    return { ticker: s.slice(STOCK_PREFIX.length), country: 'United States' };
  if (s.startsWith(CA_STOCK_PREFIX) && TICKER_RE.test(s.slice(CA_STOCK_PREFIX.length)))
    return { ticker: s.slice(CA_STOCK_PREFIX.length), country: 'Canada', exchange: 'TSX' };
  return null;
}

/** Nombre para enseñar: sin el prefijo interno de mercado; Toronto lleva «.TO», como en los widgets. */
export function symbolLabel(s: string): string {
  const parts = stockParts(s);
  if (!parts) return s;
  return parts.country === 'Canada' ? `${parts.ticker}.TO` : parts.ticker;
}

export const isStockSymbol = (s: string) => stockParts(s) !== null;
export const isUsStockSymbol = (s: string) => stockParts(s)?.country === 'United States';

export interface StockMatch {
  symbol: string;
  ticker: string;
  name: string;
  /** Bolsa donde cotiza; la entrada genérica no la conoce. */
  exchange?: string;
  /** Sin indicar, es una acción. */
  kind?: 'ETF' | 'Fondo';
}
