import { tr } from './i18n';
/** Mezcla en el buscador los pares de Binance y las acciones. */
import type { Market } from './search';
import { isSparceroSymbol, sparceroKey } from './sparcero';
import { CA_STOCK_PREFIX, SPARCERO_VENUES, STOCK_PREFIX, type StockMatch } from './stockSymbol';

const stock = (ticker: string, name: string, exchange?: string, prefix = STOCK_PREFIX): StockMatch => ({
  symbol: `${prefix}${ticker}`,
  ticker,
  name,
  ...(exchange && { exchange }),
});
const etf = (ticker: string, name: string, exchange: string): StockMatch => ({ ...stock(ticker, name, exchange), kind: 'ETF' });

/** Lista fija: sin clave no hay buscador de acciones. Las tres primeras se muestran sin escribir nada. */
export const STOCKS: StockMatch[] = [
  stock('AAPL', 'Apple', 'NASDAQ'),
  stock('MSFT', 'Microsoft', 'NASDAQ'),
  stock('NVDA', 'NVIDIA', 'NASDAQ'),
  stock('GOOGL', 'Alphabet (Google)', 'NASDAQ'),
  stock('AMZN', 'Amazon', 'NASDAQ'),
  stock('META', 'Meta Platforms', 'NASDAQ'),
  stock('TSLA', 'Tesla', 'NASDAQ'),
  stock('AMD', 'Advanced Micro Devices', 'NASDAQ'),
  stock('PLTR', 'Palantir', 'NASDAQ'),
  stock('NFLX', 'Netflix', 'NASDAQ'),
  stock('INTC', 'Intel', 'NASDAQ'),
  stock('JPM', 'JPMorgan Chase', 'NYSE'),
  stock('V', 'Visa', 'NYSE'),
  stock('KO', 'Coca-Cola', 'NYSE'),
  stock('DIS', 'Walt Disney', 'NYSE'),
  etf('SPY', 'SPDR S&P 500 ETF', 'NYSE'),
  etf('QQQ', 'Invesco QQQ (Nasdaq 100)', 'NASDAQ'),
  stock('FFH', 'Fairfax Financial Holdings (Toronto)', 'TSX', CA_STOCK_PREFIX),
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

/** Un ISIN se ofrece en la bolsa de su país, o en todas si no tiene; «MIC:ISIN» elige una. */
function sparceroMatches(q: string): StockMatch[] {
  const [isin, venue] = q.split(':').reverse();
  const venues = Object.keys(SPARCERO_VENUES);
  const home = venues.filter((v) => SPARCERO_VENUES[v] === isin.slice(0, 2));
  return (venue ? [venue] : home.length ? home : venues)
    .filter((v) => isSparceroSymbol(`${v}:${isin}`))
    .map((v) => stock(isin, 'Sparcero', v, `${v}:`));
}

/** Por principio de ticker o de nombre. Si el ticker no está en la lista, se ofrece tal cual. */
export function findStocks(query: string, offerUnknown: boolean): StockMatch[] {
  const q = query.trim().toUpperCase();
  if (!q) return POPULAR_STOCKS;
  const isin = sparceroKey() ? sparceroMatches(q) : [];
  if (isin.length) return isin;
  const hits = STOCKS.filter((s) => s.ticker.startsWith(q) || matchesName(s.name, q)).slice(0, 5);
  if (offerUnknown && /^[A-Z]{1,5}([.][A-Z])?$/.test(q) && !hits.some((s) => s.ticker === q)) hits.push(stock(q, UNKNOWN));
  return hits;
}

/** Las acciones van primero solo si el texto es exactamente uno de sus tickers y está en la lista. */
export function mergeResults(markets: readonly Market[], stocks: readonly StockMatch[], query: string): (Market | StockMatch)[] {
  const q = query.toUpperCase();
  return stocks.some((s) => s.ticker === q && STOCKS.some((k) => k.ticker === q)) ? [...stocks, ...markets] : [...markets, ...stocks];
}
