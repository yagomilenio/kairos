import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import type { KV } from './drawings';
import { errMsg } from './errMsg';

export const COINGECKO_REST = relayUrl('coingecko');
/** Los datos de capitalización cambian despacio y el plan gratuito limita las peticiones. */
export const CACHE_TTL_MS = 10 * 60_000;
export const MARKETS_CHUNK = 50;
const CACHE_KEY = 'kairos:coingecko-cache';

/** Caché solo en memoria: las condiciones de CoinGecko piden cifrar lo que se almacene. */
const mem = new Map<string, string>();
export const memoryStore: KV = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => void mem.set(k, v),
  removeItem: (k) => void mem.delete(k),
};

/** Borra la caché que versiones anteriores dejaron en el navegador. */
export function purgeStoredCache(store: { removeItem(k: string): void }): void {
  store.removeItem(CACHE_KEY);
}

/** Activos de cotización de Binance, de más largo a más corto para que FDUSD gane a USD, etc. */
const QUOTES = ['FDUSD', 'USDT', 'USDC', 'BUSD', 'TUSD', 'USDP', 'DAI', 'EUR', 'TRY', 'BRL', 'GBP', 'BTC', 'ETH', 'BNB'].sort(
  (a, b) => b.length - a.length,
);

/** Activo base de un par de Binance (BTCUSDT -> BTC). Null si no termina en un activo de cotización conocido. */
export function baseAsset(symbol: string): string | null {
  const s = symbol.trim().toUpperCase();
  for (const q of QUOTES) {
    if (s.length > q.length && s.endsWith(q)) return s.slice(0, -q.length);
  }
  return null;
}

export interface CoinMarket {
  id: string;
  /** En minúsculas, como lo devuelve CoinGecko. */
  symbol: string;
  name: string;
  marketCap: number | null;
  rank: number | null;
  fdv: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  ath: number | null;
  atl: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseMarket(raw: unknown): CoinMarket | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.symbol !== 'string') return null;
  return {
    id: r.id,
    symbol: r.symbol.toLowerCase(),
    name: typeof r.name === 'string' ? r.name : r.id,
    marketCap: num(r.market_cap),
    rank: num(r.market_cap_rank),
    fdv: num(r.fully_diluted_valuation),
    circulatingSupply: num(r.circulating_supply),
    totalSupply: num(r.total_supply),
    maxSupply: num(r.max_supply),
    ath: num(r.ath),
    atl: num(r.atl),
  };
}

/**
 * El ticker no es único en CoinGecko. Por cada símbolo se elige el de mejor ranking
 * (menor número); sin ranking pierde frente a cualquiera con él. Heurística: puede
 * asociar un ticker poco común a una moneda que no es la listada en Binance.
 */
export function pickBySymbol(rows: readonly CoinMarket[]): Record<string, CoinMarket> {
  const best: Record<string, CoinMarket> = {};
  for (const c of rows) {
    const cur = best[c.symbol];
    const better = !cur || (c.rank !== null && (cur.rank === null || c.rank < cur.rank));
    if (better) best[c.symbol] = c;
  }
  return best;
}

export function marketsUrl(bases: readonly string[]): string {
  const p = new URLSearchParams({
    vs_currency: 'usd',
    symbols: bases.map((b) => b.toLowerCase()).join(','),
    per_page: '250',
    page: '1',
  });
  return `${COINGECKO_REST}/coins/markets?${p.toString()}`;
}

export type MarketsFetcher = (bases: string[], signal?: AbortSignal) => Promise<CoinMarket[]>;

export const fetchMarkets: MarketsFetcher = async (bases, signal) => {
  const res = await apiFetch(marketsUrl(bases), { signal: timeoutSignal(20_000, signal) });
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
  const rows = (await res.json()) as unknown[];
  return Array.isArray(rows) ? rows.map(parseMarket).filter((c): c is CoinMarket => c !== null) : [];
};

interface CacheEntry {
  at: number;
  /** Null = CoinGecko no conoce ese símbolo (también se cachea para no repetir la consulta). */
  coin: CoinMarket | null;
}
type Cache = Record<string, CacheEntry>;

function loadCache(store: KV): Cache {
  try {
    const raw = store.getItem(CACHE_KEY);
    const p: unknown = raw ? JSON.parse(raw) : null;
    return p && typeof p === 'object' && !Array.isArray(p) ? (p as Cache) : {};
  } catch {
    return {};
  }
}

function saveCache(store: KV, c: Cache): void {
  try {
    store.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    /* almacenamiento lleno o bloqueado */
  }
}

export interface MarketsResult {
  /** Por activo base en mayúsculas. Null = desconocido para CoinGecko. Ausente = no se pudo obtener. */
  data: Record<string, CoinMarket | null>;
  /** Mensaje si alguna petición falló; los datos caducados de la caché se devuelven igualmente. */
  error?: string;
}

/**
 * Capitalización y suministro para varios activos base, con caché en `store` (TTL 10 min).
 * Solo se piden los que faltan o han caducado, en lotes. Si una petición falla (p. ej. 429),
 * se devuelven los datos caducados que hubiera y el error, sin tirar la tabla entera.
 */
export async function getMarkets(
  store: KV,
  bases: readonly string[],
  now: number,
  fetcher: MarketsFetcher = fetchMarkets,
  signal?: AbortSignal,
): Promise<MarketsResult> {
  const wanted = [...new Set(bases.map((b) => b.toUpperCase()))];
  const cache = loadCache(store);
  const stale = wanted.filter((b) => !cache[b] || now - cache[b].at >= CACHE_TTL_MS);
  let error: string | undefined;

  for (let i = 0; i < stale.length; i += MARKETS_CHUNK) {
    const chunk = stale.slice(i, i + MARKETS_CHUNK);
    try {
      const picked = pickBySymbol(await fetcher(chunk, signal));
      for (const b of chunk) cache[b] = { at: now, coin: picked[b.toLowerCase()] ?? null };
    } catch (e) {
      error = errMsg(e);
      if (signal?.aborted) break;
    }
  }
  if (stale.length > 0) saveCache(store, cache);

  const data: MarketsResult['data'] = {};
  for (const b of wanted) if (cache[b]) data[b] = cache[b].coin;
  return error === undefined ? { data } : { data, error };
}
