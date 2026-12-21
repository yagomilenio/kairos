/** Analizador de acciones de EE. UU. con Finnhub. La clave la pone cada usuario y solo se guarda en su navegador. */

export const KEY_STORAGE = 'kairos:stocks:key';
export const DEFAULT_STOCKS = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'JPM', 'KO', 'XOM'];
const BASE = 'https://finnhub.io/api/v1';

export interface StockRow {
  symbol: string;
  name: string | null;
  sector: string | null;
  price: number | null;
  changePct: number | null;
  marketCap: number | null;
  pe: number | null;
  eps: number | null;
  rating: string | null;
}

export type StockKey = keyof StockRow;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null ? (v as Obj) : {});
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Consenso del periodo más reciente: media de -2 (venta fuerte) a +2 (compra fuerte). */
export function consensus(trends: unknown): string | null {
  if (!Array.isArray(trends)) return null;
  const latest = trends.map(obj).sort((a, b) => String(b.period).localeCompare(String(a.period)))[0];
  if (!latest) return null;
  const n = (k: string) => num(latest[k]) ?? 0;
  const total = n('strongBuy') + n('buy') + n('hold') + n('sell') + n('strongSell');
  if (total === 0) return null;
  const score = (2 * n('strongBuy') + n('buy') - n('sell') - 2 * n('strongSell')) / total;
  return score >= 0.5 ? 'Compra' : score <= -0.5 ? 'Venta' : 'Neutral';
}

export function toRow(symbol: string, quote: unknown, profile: unknown, metrics: unknown, trends: unknown): StockRow {
  const q = obj(quote);
  const p = obj(profile);
  const m = obj(obj(metrics).metric);
  // Finnhub devuelve precio 0 para un símbolo que no conoce.
  const price = num(q.c) || null;
  const cap = num(p.marketCapitalization);
  return {
    symbol,
    name: str(p.name),
    sector: str(p.finnhubIndustry),
    price,
    changePct: price === null ? null : num(q.dp),
    marketCap: cap ? cap * 1e6 : null,
    pe: num(m.peTTM),
    eps: num(m.epsTTM),
    rating: consensus(trends),
  };
}

export async function fetchStock(symbol: string, key: string, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<StockRow> {
  const get = async (path: string): Promise<unknown> => {
    // La clave va en la URL: el CORS de Finnhub no admite la cabecera X-Finnhub-Token.
    const res = await fetcher(`${BASE}${path}&token=${encodeURIComponent(key)}`, { signal });
    if (res.status === 401) throw new Error('Clave de Finnhub no válida');
    if (res.status === 429) throw new Error('Límite de peticiones alcanzado, espera un minuto');
    if (!res.ok) throw new Error(`Finnhub respondió ${res.status}`);
    return res.json();
  };
  const s = encodeURIComponent(symbol);
  const [q, p, m, r] = await Promise.all([
    get(`/quote?symbol=${s}`),
    get(`/stock/profile2?symbol=${s}`),
    get(`/stock/metric?symbol=${s}&metric=all`),
    get(`/stock/recommendation?symbol=${s}`),
  ]);
  return toRow(symbol, q, p, m, r);
}

/** Ordena sin mutar; los valores ausentes van siempre al final. */
export function sortStocks(rows: readonly StockRow[], key: StockKey, dir: 'asc' | 'desc'): StockRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string));
  });
}
