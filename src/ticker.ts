import { timeoutSignal } from './abort';
import { apiFetch } from './apiTransport';
import { BINANCE_REST } from './binance';

/** Estadísticas de 24 h de /api/v3/ticker/24hr. Un campo ausente o no numérico queda en null. */
export interface Ticker24h {
  symbol: string;
  lastPrice: number | null;
  priceChangePercent: number | null;
  openPrice: number | null;
  highPrice: number | null;
  lowPrice: number | null;
  prevClosePrice: number | null;
  weightedAvgPrice: number | null;
  /** Volumen en unidades del activo base. */
  volume: number | null;
  /** Volumen en unidades del activo de cotización (importe negociado). */
  quoteVolume: number | null;
  bidPrice: number | null;
  askPrice: number | null;
  trades: number | null;
}

const num = (v: unknown): number | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function parseTicker(raw: unknown): Ticker24h | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.symbol !== 'string' || r.symbol === '') return null;
  return {
    symbol: r.symbol,
    lastPrice: num(r.lastPrice),
    priceChangePercent: num(r.priceChangePercent),
    openPrice: num(r.openPrice),
    highPrice: num(r.highPrice),
    lowPrice: num(r.lowPrice),
    prevClosePrice: num(r.prevClosePrice),
    weightedAvgPrice: num(r.weightedAvgPrice),
    volume: num(r.volume),
    quoteVolume: num(r.quoteVolume),
    bidPrice: num(r.bidPrice),
    askPrice: num(r.askPrice),
    trades: num(r.count),
  };
}

/** Diferencia ask - bid en % del punto medio. Null sin libro (bid/ask 0 o ausentes). */
export function spreadPct(bid: number | null, ask: number | null): number | null {
  if (bid === null || ask === null || !(bid > 0) || !(ask > 0) || ask < bid) return null;
  return ((ask - bid) / ((ask + bid) / 2)) * 100;
}

/** Posición del precio dentro del rango de 24 h, de 0 (mínimo) a 100 (máximo). Null con rango plano. */
export function rangePosition24h(t: Pick<Ticker24h, 'lastPrice' | 'highPrice' | 'lowPrice'>): number | null {
  const { lastPrice: p, highPrice: h, lowPrice: l } = t;
  if (p === null || h === null || l === null || !(h > l)) return null;
  return ((p - l) / (h - l)) * 100;
}

export const TICKER_CHUNK = 100;

export function tickersUrl(symbols: readonly string[]): string {
  return `${BINANCE_REST}/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
}

/** Binance responde {"code":-1121,"msg":"Invalid symbol."} cuando algún símbolo del lote no existe. */
function isInvalidSymbol(body: string): boolean {
  try {
    return (JSON.parse(body) as { code?: unknown }).code === -1121;
  } catch {
    return false;
  }
}

/**
 * Un símbolo inexistente hace que Binance rechace TODA la petición con 400. Si pasa con
 * varios símbolos se parte la lista a la mitad hasta aislar el culpable, que se descarta.
 */
async function fetchChunk(list: string[], signal?: AbortSignal): Promise<Ticker24h[]> {
  const res = await apiFetch(tickersUrl(list), { signal: timeoutSignal(20_000, signal) });
  if (res.ok) {
    const rows = (await res.json()) as unknown[];
    return Array.isArray(rows) ? rows.map(parseTicker).filter((t): t is Ticker24h => t !== null) : [];
  }
  if (res.status === 400) {
    const body = await res.text().catch(() => '');
    if (!isInvalidSymbol(body)) throw new Error(`Binance 400: ${body}`);
    if (list.length === 1) return [];
    const mid = list.length >> 1;
    return [...(await fetchChunk(list.slice(0, mid), signal)), ...(await fetchChunk(list.slice(mid), signal))];
  }
  throw new Error(`Binance ${res.status}: ${await res.text().catch(() => '')}`);
}

/** Ticker 24 h de varios símbolos, en lotes de TICKER_CHUNK. Devuelve un mapa por símbolo. */
export async function fetchTickers(symbols: readonly string[], signal?: AbortSignal): Promise<Record<string, Ticker24h>> {
  const uniq = [...new Set(symbols.map((s) => s.toUpperCase()))];
  const out: Record<string, Ticker24h> = {};
  for (let i = 0; i < uniq.length; i += TICKER_CHUNK) {
    for (const t of await fetchChunk(uniq.slice(i, i + TICKER_CHUNK), signal)) out[t.symbol] = t;
  }
  return out;
}
