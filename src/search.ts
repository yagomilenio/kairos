import { timeoutSignal } from './abort';
import { apiFetch } from './apiTransport';
import { BINANCE_REST } from './binance';

export interface Market {
  symbol: string;
  base: string;
  quote: string;
  price: number;
  changePct: number;
  quoteVolume: number;
}

/** Monedas de cotización reconocidas, en orden de preferencia al desempatar. */
export const QUOTES = ['USDT', 'USDC', 'EUR', 'BTC', 'FDUSD', 'ETH', 'BNB', 'TRY', 'BRL', 'JPY'] as const;

/** Nombres habituales, para poder buscar «bitcoin» en lugar de «BTC». */
const NAMES: Record<string, string> = {
  ADA: 'Cardano',
  ATOM: 'Cosmos',
  AVAX: 'Avalanche',
  BCH: 'Bitcoin Cash',
  BNB: 'BNB',
  BTC: 'Bitcoin',
  DOGE: 'Dogecoin',
  DOT: 'Polkadot',
  ETH: 'Ethereum',
  LINK: 'Chainlink',
  LTC: 'Litecoin',
  NEAR: 'Near Protocol',
  PEPE: 'Pepe',
  SHIB: 'Shiba Inu',
  SOL: 'Solana',
  SUI: 'Sui',
  TON: 'Toncoin',
  TRX: 'Tron',
  UNI: 'Uniswap',
  XLM: 'Stellar',
  XRP: 'Ripple',
};

export const marketName = (base: string): string => NAMES[base] ?? '';

/** Fila de /api/v3/ticker/24hr?type=MINI. */
interface MiniTicker {
  symbol: string;
  openPrice: string;
  lastPrice: string;
  quoteVolume: string;
}

/** Separa un par en base y cotización; null si la cotización no se reconoce (p. ej. una acción). */
export function splitSymbol(symbol: string): { base: string; quote: string } | null {
  const quote = QUOTES.find((q) => symbol.length > q.length && symbol.endsWith(q));
  return quote ? { base: symbol.slice(0, -quote.length), quote } : null;
}

/** Descarta pares sin volumen (retirados) o con cotización no reconocida. */
export function parseMarkets(rows: readonly MiniTicker[]): Market[] {
  const out: Market[] = [];
  for (const r of rows) {
    const pair = splitSymbol(r.symbol);
    const quoteVolume = Number(r.quoteVolume);
    if (!pair || !(quoteVolume > 0)) continue;
    const price = Number(r.lastPrice);
    const open = Number(r.openPrice);
    out.push({
      symbol: r.symbol,
      ...pair,
      price,
      changePct: open > 0 ? ((price - open) / open) * 100 : 0,
      quoteVolume,
    });
  }
  return out;
}

export async function fetchMarkets(signal?: AbortSignal): Promise<Market[]> {
  const res = await apiFetch(`${BINANCE_REST}/api/v3/ticker/24hr?type=MINI`, { signal: timeoutSignal(20_000, signal) });
  if (!res.ok) throw new Error(`Binance ${res.status}`);
  return parseMarkets((await res.json()) as MiniTicker[]);
}

/** 0 es la mejor coincidencia; null, ninguna. */
function score(m: Market, q: string): number | null {
  const name = marketName(m.base).toUpperCase().replace(/ /g, '');
  if (m.symbol === q) return 0;
  if (m.base === q) return 1;
  if (m.base.startsWith(q)) return 2;
  if (name.startsWith(q)) return 3;
  if (m.symbol.startsWith(q)) return 4;
  if (m.symbol.includes(q) || name.includes(q)) return 5;
  return null;
}

const quoteRank = (quote: string) => (QUOTES as readonly string[]).indexOf(quote);

/**
 * Ordena por calidad de coincidencia, después por cotización preferida y por volumen.
 * El volumen solo se compara dentro de una misma cotización: las unidades difieren.
 * Sin texto devuelve los pares con más volumen en la cotización `preferred`, que además va primero.
 */
export function searchMarkets(markets: readonly Market[], query: string, limit = 8, preferred = 'USDT'): Market[] {
  const rank = (quote: string) => (quote === preferred ? -1 : quoteRank(quote));
  const q = query.toUpperCase().replace(/[\s/\-_]/g, '');
  const hits: { m: Market; s: number }[] = [];
  for (const m of markets) {
    const s = q === '' ? (m.quote === preferred ? 0 : null) : score(m, q);
    if (s !== null) hits.push({ m, s });
  }
  hits.sort((a, b) => a.s - b.s || rank(a.m.quote) - rank(b.m.quote) || b.m.quoteVolume - a.m.quoteVolume);
  return hits.slice(0, limit).map((h) => h.m);
}
