/** Mezcla en el buscador los pares de Binance y las acciones. */
import type { Market } from './search';
import { STOCK_PREFIX, type StockMatch } from './twelvedata';

const stock = (ticker: string, name: string): StockMatch => ({ symbol: `${STOCK_PREFIX}${ticker}`, ticker, name, exchange: 'NASDAQ' });

/** Se muestran sin escribir nada, sin gastar peticiones. */
export const POPULAR_STOCKS: StockMatch[] = [
  stock('AAPL', 'Apple Inc.'),
  stock('MSFT', 'Microsoft Corporation'),
  stock('NVDA', 'NVIDIA Corporation'),
];

/** Las acciones van primero solo si el texto es exactamente uno de sus tickers. */
export function mergeResults(markets: readonly Market[], stocks: readonly StockMatch[], query: string): (Market | StockMatch)[] {
  const q = query.toUpperCase();
  const top = stocks.slice(0, 5);
  return top.some((s) => s.ticker === q) ? [...top, ...markets] : [...markets, ...top];
}
