/** Bolsas africanas con MansaAPI, por el relé y solo con la clave del usuario: el plan gratuito da precio, no velas. */
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import { tr } from './i18n';
import { getKey } from './keys';

export const MANSA_KEY_STORAGE = 'kairos:mansa:key';

export const mansaKey = (): string => getKey(MANSA_KEY_STORAGE);

export interface AfricanStock {
  ticker: string;
  name: string;
  exchange: string;
  currency: string;
  price: number;
  changePct: number | null;
  /** Momento del dato en milisegundos, si viene. */
  time: number | null;
}

export function parseMansaSearch(body: unknown): AfricanStock[] {
  const b = (body ?? {}) as { success?: boolean; data?: unknown };
  if (b.success !== true || !Array.isArray(b.data)) throw new Error(tr('Respuesta no válida de MansaAPI', 'Invalid response from MansaAPI'));
  return (b.data as Record<string, unknown>[]).flatMap((s) => {
    const { ticker, name, exchange, currency, price, change_pct: pct, last_updated: updated } = s ?? {};
    if (typeof ticker !== 'string' || typeof name !== 'string' || typeof exchange !== 'string') return [];
    if (typeof currency !== 'string' || typeof price !== 'number' || !(price > 0)) return [];
    const time = typeof updated === 'string' ? Date.parse(updated) : Number.NaN;
    return [{ ticker, name, exchange, currency, price, changePct: typeof pct === 'number' ? pct : null, time: Number.isFinite(time) ? time : null }];
  });
}

export async function searchMansa(query: string, key: string, signal?: AbortSignal): Promise<AfricanStock[]> {
  const p = new URLSearchParams({ q: query });
  const res = await apiFetch(`${relayUrl('mansa')}/markets/search?${p.toString()}`, {
    headers: { authorization: `Bearer ${key}` },
    signal: timeoutSignal(20_000, signal),
  });
  if (res.status === 401 || res.status === 403) throw new Error(tr('Clave de MansaAPI no válida', 'Invalid MansaAPI key'));
  if (res.status === 429) throw new Error(tr('Límite de consultas de MansaAPI alcanzado', 'MansaAPI request limit reached'));
  if (!res.ok) throw new Error(`MansaAPI ${res.status}`);
  return parseMansaSearch(await res.json());
}
