/** Arabia Saudí (Tadawul) con la clave gratuita de SAHMK: precio con 15 min de retraso, sin histórico y 100 peticiones al día. */
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import { LOCALE } from './format';
import { tr } from './i18n';
import { getKey } from './keys';
import { stockParts } from './stockSymbol';

export const SAHMK_KEY_STORAGE = 'kairos:sahmk:key';

const TTL_MS = 30 * 60_000;
/** Tras un error no se vuelve a preguntar enseguida: cada intento gasta cupo. */
const ERROR_TTL_MS = 15 * 60_000;
/** Cubre el fin de semana saudí (viernes y sábado) con margen. */
const STALE_MS = 4 * 86_400_000;

export interface SahmkQuote {
  price: number;
  changePct: number;
  /** Milisegundos desde 1970. */
  time: number;
  stale: boolean;
}

type Stored = { at: number; price: number; changePct: number; time: number };

const memory = new Map<string, Stored>();
const failures = new Map<string, { until: number; error: Error }>();
const pending = new Map<string, Promise<Stored>>();

export const sahmkKey = (): string => getKey(SAHMK_KEY_STORAGE);
export const isSaudiSymbol = (symbol: string): boolean => stockParts(symbol)?.country === 'Saudi Arabia';
export const usesSahmk = (symbol: string): boolean => isSaudiSymbol(symbol) && sahmkKey() !== '';

export function parseSahmkQuote(body: unknown): Omit<Stored, 'at'> {
  const b = (body ?? {}) as { price?: unknown; change_percent?: unknown; updated_at?: unknown };
  const price = Number(b.price);
  const changePct = Number(b.change_percent);
  const time = Date.parse(String(b.updated_at));
  if (!(price > 0) || !Number.isFinite(changePct) || !Number.isFinite(time)) throw new Error(tr('Respuesta no válida de SAHMK', 'Invalid response from SAHMK'));
  return { price, changePct, time };
}

function statusError(status: number): Error {
  if (status === 401 || status === 403) return new Error(tr('SAHMK rechaza la clave', 'SAHMK rejects the key'));
  if (status === 429) return new Error(tr('Has alcanzado el límite de consultas de SAHMK', 'You have reached the SAHMK request limit'));
  return new Error(`SAHMK ${status}`);
}

async function get(path: string): Promise<unknown> {
  const res = await apiFetch(`${relayUrl('sahmk')}/${path}`, { headers: { 'X-Api-Key': sahmkKey() }, signal: timeoutSignal(20_000) });
  if (!res.ok) throw statusError(res.status);
  return res.json();
}

function readCache(id: string): Stored | null {
  try {
    return JSON.parse(localStorage.getItem(id) ?? 'null');
  } catch {
    return null;
  }
}

async function download(id: string, ticker: string): Promise<Stored> {
  const stored = { ...parseSahmkQuote(await get(`quote/${ticker}/`)), at: Date.now() };
  memory.set(id, stored);
  try {
    localStorage.setItem(id, JSON.stringify(stored));
  } catch {
    // sin caché persistente solo se gasta más cupo
  }
  return stored;
}

const toQuote = ({ price, changePct, time }: Stored): SahmkQuote => ({ price, changePct, time, stale: Date.now() - time > STALE_MS });

/** Lo que se enseña en lugar de la gráfica. */
export function sahmkNotice({ price, changePct, time, stale }: SahmkQuote): string {
  const value = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(price);
  const change = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(changePct);
  const when = new Date(time).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' });
  const old = stale ? tr(' Es un dato antiguo.', ' This is old data.') : '';
  return tr(
    `La clave gratuita de SAHMK no da histórico, así que no hay gráfica. Último precio: ${value} SAR (${change} %), ${when}, con 15 min de retraso.${old}`,
    `The free SAHMK key has no history, so there is no chart. Last price: ${value} SAR (${change}%), ${when}, delayed 15 min.${old}`,
  );
}

export async function fetchSahmkQuote(symbol: string): Promise<SahmkQuote> {
  const ticker = stockParts(symbol)!.ticker;
  const id = `kairos:sahmk:cache:${ticker}`;
  const hit = memory.get(id) ?? readCache(id);
  if (hit && Date.now() - hit.at < TTL_MS) return toQuote(hit);
  const failKey = `${sahmkKey()}|${ticker}`;
  const failure = failures.get(failKey);
  try {
    if (failure && Date.now() < failure.until) throw failure.error;
    let job = pending.get(id);
    if (!job) {
      job = download(id, ticker)
        .catch((e: Error) => {
          // sin red no se ha gastado cupo
          if (!(e instanceof TypeError)) failures.set(failKey, { until: Date.now() + ERROR_TTL_MS, error: e });
          throw e;
        })
        .finally(() => pending.delete(id));
      pending.set(id, job);
    }
    return toQuote(await job);
  } catch (e) {
    // mejor un precio antiguo, marcado como tal, que nada
    if (hit) return { ...toQuote(hit), stale: true };
    throw e;
  }
}

export interface SahmkCompany {
  ticker: string;
  name: string;
  nameAr: string;
  etf: boolean;
}

const DIRECTORY_ID = 'kairos:sahmk:directory';
const DIRECTORY_TTL_MS = 7 * 86_400_000;
const PAGE = 500;
let directory: { at: number; rows: SahmkCompany[] } | null = null;
let loading: Promise<SahmkCompany[]> | null = null;
let directoryFailure: { key: string; until: number; error: Error } | null = null;

async function downloadDirectory(): Promise<SahmkCompany[]> {
  const rows: SahmkCompany[] = [];
  for (let offset = 0; offset < 4 * PAGE; offset += PAGE) {
    const body = (await get(`companies/?limit=${PAGE}&offset=${offset}`)) as {
      total?: number;
      results?: { symbol: string; name_en?: string; name_ar?: string; is_etf?: boolean; security_type?: string }[];
    };
    for (const r of body.results ?? []) {
      // los sukuk son deuda, no acciones
      if (r.security_type !== 'Sukuk') rows.push({ ticker: r.symbol, name: r.name_en || r.name_ar || r.symbol, nameAr: r.name_ar ?? '', etf: r.is_etf === true });
    }
    if (offset + PAGE >= (body.total ?? 0)) break;
  }
  directory = { at: Date.now(), rows };
  try {
    localStorage.setItem(DIRECTORY_ID, JSON.stringify(directory));
  } catch {
    // sin caché persistente solo se gasta más cupo
  }
  return rows;
}

async function companies(): Promise<SahmkCompany[]> {
  const hit = directory ?? (readCache(DIRECTORY_ID) as unknown as typeof directory);
  if (hit && Date.now() - hit.at < DIRECTORY_TTL_MS) return hit.rows;
  const key = sahmkKey();
  if (directoryFailure && directoryFailure.key === key && Date.now() < directoryFailure.until) throw directoryFailure.error;
  loading ??= downloadDirectory()
    .catch((e: Error) => {
      if (!(e instanceof TypeError)) directoryFailure = { key, until: Date.now() + ERROR_TTL_MS, error: e };
      throw e;
    })
    .finally(() => (loading = null));
  return loading;
}

/** Se filtra en el dispositivo: buscar en SAHMK gastaría una petición por cada tecleo. */
export async function searchSahmk(query: string): Promise<SahmkCompany[]> {
  const q = query.trim().toLowerCase();
  return (await companies()).filter((c) => c.ticker.startsWith(q) || c.name.toLowerCase().includes(q) || c.nameAr.includes(q)).slice(0, 5);
}
