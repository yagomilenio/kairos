/** Acciones: el prefijo indica el mercado para no confundirlas con un par de Binance. */
export const STOCK_PREFIX = 'US:';
export const CA_STOCK_PREFIX = 'CA:';

const TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;

interface Market {
  country: string;
  /** Sin indicar, vale cualquier bolsa del país. */
  exchange?: string;
}

/** Prefijo de cada mercado. Una bolsa por país, para no duplicar cada valor. */
const MARKETS: Record<string, Market> = {
  US: { country: 'United States' },
  CA: { country: 'Canada', exchange: 'TSX' },
  ES: { country: 'Spain', exchange: 'BME' },
  DE: { country: 'Germany', exchange: 'XETR' },
  FR: { country: 'France', exchange: 'Euronext' },
  GB: { country: 'United Kingdom', exchange: 'LSE' },
  NL: { country: 'Netherlands', exchange: 'Euronext' },
  BE: { country: 'Belgium', exchange: 'Euronext' },
  PT: { country: 'Portugal', exchange: 'Euronext' },
  IT: { country: 'Italy', exchange: 'MTA' },
  CH: { country: 'Switzerland', exchange: 'SIX' },
  SE: { country: 'Sweden', exchange: 'OMX' },
  NO: { country: 'Norway', exchange: 'OSE' },
  DK: { country: 'Denmark', exchange: 'OMXC' },
  FI: { country: 'Finland', exchange: 'OMXH' },
  AT: { country: 'Austria', exchange: 'VSE' },
  PL: { country: 'Poland', exchange: 'GPW' },
  JP: { country: 'Japan', exchange: 'JPX' },
  HK: { country: 'Hong Kong', exchange: 'HKEX' },
  CN: { country: 'China' },
  IN: { country: 'India', exchange: 'NSE' },
  KR: { country: 'South Korea', exchange: 'KRX' },
  TW: { country: 'Taiwan', exchange: 'TWSE' },
  SG: { country: 'Singapore', exchange: 'SGX' },
  AU: { country: 'Australia', exchange: 'ASX' },
  NZ: { country: 'New Zealand', exchange: 'NZX' },
  MX: { country: 'Mexico', exchange: 'BMV' },
  BR: { country: 'Brazil', exchange: 'Bovespa' },
  AR: { country: 'Argentina', exchange: 'BCBA' },
  CL: { country: 'Chile', exchange: 'BVS' },
  CO: { country: 'Colombia', exchange: 'BVC' },
  PE: { country: 'Peru', exchange: 'BVL' },
  AE: { country: 'United Arab Emirates' },
  ZA: { country: 'South Africa', exchange: 'JSE' },
};

export interface StockParts extends Market {
  ticker: string;
}

/** US:AAPL es EE. UU.; CA:FFH es Toronto; ES:SAN es Madrid. */
export function stockParts(s: string): StockParts | null {
  const [prefix, ticker, ...rest] = s.split(':');
  if (rest.length || !Object.hasOwn(MARKETS, prefix) || !TICKER_RE.test(ticker ?? '')) return null;
  return { ticker, ...MARKETS[prefix] };
}

/** El símbolo interno de un resultado del buscador, o null si su bolsa no está en la lista. */
export function marketSymbol(ticker: string, country: string, exchange: string): string | null {
  const prefix = Object.keys(MARKETS).find((p) => MARKETS[p].country === country && (p === 'US' || !MARKETS[p].exchange || MARKETS[p].exchange === exchange));
  const symbol = `${prefix}:${ticker}`;
  return prefix && stockParts(symbol) ? symbol : null;
}

/** Nombre para enseñar: EE. UU. sin sufijo, Toronto con «.TO», como en los widgets, y el resto con su país. */
export function symbolLabel(s: string): string {
  const parts = stockParts(s);
  if (!parts) return s;
  const prefix = s.slice(0, s.indexOf(':'));
  if (prefix === 'US') return parts.ticker;
  return `${parts.ticker}.${prefix === 'CA' ? 'TO' : prefix}`;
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
