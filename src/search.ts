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
const QUOTES = ['USDT', 'USDC', 'EUR', 'BTC', 'FDUSD', 'ETH', 'BNB', 'TRY', 'BRL', 'JPY'] as const;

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

/** Descarta pares sin volumen (retirados) o con cotización no reconocida. */
export function parseMarkets(rows: readonly MiniTicker[]): Market[] {
  const out: Market[] = [];
  for (const r of rows) {
    const quote = QUOTES.find((q) => r.symbol.length > q.length && r.symbol.endsWith(q));
    const quoteVolume = Number(r.quoteVolume);
    if (!quote || !(quoteVolume > 0)) continue;
    const price = Number(r.lastPrice);
    const open = Number(r.openPrice);
    out.push({
      symbol: r.symbol,
      base: r.symbol.slice(0, -quote.length),
      quote,
      price,
      changePct: open > 0 ? ((price - open) / open) * 100 : 0,
      quoteVolume,
    });
  }
  return out;
}

export async function fetchMarkets(signal?: AbortSignal): Promise<Market[]> {
  const res = await fetch(`${BINANCE_REST}/api/v3/ticker/24hr?type=MINI`, { signal });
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
 * Sin texto devuelve los pares USDT con más volumen.
 */
export function searchMarkets(markets: readonly Market[], query: string, limit = 8): Market[] {
  const q = query.toUpperCase().replace(/[\s/\-_]/g, '');
  const hits: { m: Market; s: number }[] = [];
  for (const m of markets) {
    const s = q === '' ? (m.quote === 'USDT' ? 0 : null) : score(m, q);
    if (s !== null) hits.push({ m, s });
  }
  hits.sort((a, b) => a.s - b.s || quoteRank(a.m.quote) - quoteRank(b.m.quote) || b.m.quoteVolume - a.m.quoteVolume);
  return hits.slice(0, limit).map((h) => h.m);
}
