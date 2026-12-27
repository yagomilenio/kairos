import { tr } from './i18n';
/** Mezcla en el buscador los pares de Binance y las acciones. */
import type { Market } from './search';
import { CA_STOCK_PREFIX, STOCK_PREFIX, type StockMatch } from './stockSymbol';

const stock = (ticker: string, name: string, prefix = STOCK_PREFIX): StockMatch => ({ symbol: `${prefix}${ticker}`, ticker, name });
const etf = (ticker: string, name: string): StockMatch => ({ ...stock(ticker, name), kind: 'ETF' });

/** Lista fija: sin clave no hay buscador de acciones. Las tres primeras se muestran sin escribir nada. */
export const STOCKS: StockMatch[] = [
  stock('AAPL', 'Apple'),
  stock('MSFT', 'Microsoft'),
  stock('NVDA', 'NVIDIA'),
  stock('GOOGL', 'Alphabet (Google)'),
  stock('AMZN', 'Amazon'),
  stock('META', 'Meta Platforms'),
  stock('TSLA', 'Tesla'),
  stock('AMD', 'Advanced Micro Devices'),
  stock('PLTR', 'Palantir'),
  stock('NFLX', 'Netflix'),
  stock('INTC', 'Intel'),
  stock('JPM', 'JPMorgan Chase'),
  stock('V', 'Visa'),
  stock('KO', 'Coca-Cola'),
  stock('DIS', 'Walt Disney'),
  etf('SPY', 'SPDR S&P 500 ETF'),
  etf('QQQ', 'Invesco QQQ (Nasdaq 100)'),
  stock('FFH', 'Fairfax Financial Holdings (Toronto)', CA_STOCK_PREFIX),
];

export const POPULAR_STOCKS = STOCKS.slice(0, 3);

const compact = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Cierto si el texto empieza alguna palabra del nombre, sin contar espacios ni signos. */
function matchesName(name: string, query: string): boolean {
  const q = compact(query);
  const words = name.split(/[^A-Za-z0-9]+/);
  // «ETF» es el tipo de producto: a medio escribir colaría SPY al buscar «ET».
  return q !== '' && words.some((word, i) => (word !== 'ETF' || q.startsWith(word)) && compact(words.slice(i).join('')).startsWith(q));
}

const UNKNOWN = tr('Buscar como acción', 'Search as a stock');

/** Lo del buscador sustituye a lo local, y la entrada genérica queda al final para que Intro no la elija antes. */
export function combineStocks(local: readonly StockMatch[], found: readonly StockMatch[]): StockMatch[] {
  const known = local.filter((s) => !found.some((f) => f.symbol === s.symbol));
  return [...known.filter((s) => s.name !== UNKNOWN), ...found, ...known.filter((s) => s.name === UNKNOWN)];
}

/** Por principio de ticker o de nombre. Si el ticker no está en la lista, se ofrece tal cual. */
export function findStocks(query: string, offerUnknown: boolean): StockMatch[] {
  const q = query.trim().toUpperCase();
  if (!q) return POPULAR_STOCKS;
  const hits = STOCKS.filter((s) => s.ticker.startsWith(q) || matchesName(s.name, q)).slice(0, 5);
  if (offerUnknown && /^[A-Z]{1,5}([.][A-Z])?$/.test(q) && !hits.some((s) => s.ticker === q)) hits.push(stock(q, UNKNOWN));
  return hits;
}

/** Las acciones van primero solo si el texto es exactamente uno de sus tickers y está en la lista. */
export function mergeResults(markets: readonly Market[], stocks: readonly StockMatch[], query: string): (Market | StockMatch)[] {
  const q = query.toUpperCase();
  return stocks.some((s) => s.ticker === q && STOCKS.some((k) => k.ticker === q)) ? [...stocks, ...markets] : [...markets, ...stocks];
}
