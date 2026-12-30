/** India (NSE) con IndianAPI y la clave del usuario, por el relé. Solo precio y variación: el plan gratuito no da histórico. */
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import { tr } from './i18n';
import { getKey } from './keys';
import { stockParts } from './stockSymbol';

export const INDIAN_KEY_STORAGE = 'kairos:indianapi:key';

export const indianKey = (): string => getKey(INDIAN_KEY_STORAGE);

export const usesIndian = (symbol: string): boolean => stockParts(symbol)?.country === 'India' && indianKey() !== '';

// el cupo gratuito es muy corto
const TTL_MS = 3_600_000;
// cubre un fin de semana largo sin calendario de la bolsa india
const STALE_MS = 4 * 86_400_000;
const cache = new Map<string, { at: number; quote: IndianQuote }>();

export interface IndianQuote {
  price: number;
  changePct: number;
  /** Milisegundos desde 1970. */
  time: number;
  stale: boolean;
}

interface Body {
  companyProfile?: { exchangeCodeNse?: string };
  stockDetailsReusableData?: { price?: string; percentChange?: string; date?: string; time?: string };
}

export function parseIndianQuote(body: unknown, ticker: string, now = Date.now()): IndianQuote {
  const b = (body ?? {}) as Body;
  // la búsqueda es por nombre: puede devolver otra empresa
  if (b.companyProfile?.exchangeCodeNse !== ticker) throw new Error(tr('IndianAPI no encuentra este valor', 'IndianAPI cannot find this symbol'));
  const data = b.stockDetailsReusableData;
  const price = Number(data?.price);
  const changePct = Number(data?.percentChange);
  // la fecha y la hora vienen en hora de la India
  const time = Date.parse(`${data?.date} ${data?.time} GMT+0530`);
  if (!(price > 0) || !Number.isFinite(changePct) || !Number.isFinite(time)) throw new Error(tr('Respuesta no válida de IndianAPI', 'Invalid response from IndianAPI'));
  return { price, changePct, time, stale: now - time > STALE_MS };
}

export async function fetchIndianQuote(symbol: string, signal: AbortSignal): Promise<IndianQuote> {
  const key = indianKey();
  const id = `${key}|${symbol}`;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.quote;
  const { ticker } = stockParts(symbol)!;
  const res = await apiFetch(`${relayUrl('indianapi')}/stock?${new URLSearchParams({ name: ticker }).toString()}`, {
    headers: { 'X-Api-Key': key },
    signal: timeoutSignal(20_000, signal),
  });
  if (res.status === 401 || res.status === 403) throw new Error(tr('Clave de IndianAPI no válida', 'Invalid IndianAPI key'));
  if (res.status === 429) throw new Error(tr('Cupo de IndianAPI agotado', 'IndianAPI quota exhausted'));
  if (!res.ok) throw new Error(`IndianAPI ${res.status}`);
  const quote = parseIndianQuote(await res.json(), ticker);
  cache.set(id, { at: Date.now(), quote });
  return quote;
}
