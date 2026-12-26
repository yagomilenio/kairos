/** Acciones a través del backend opcional (VITE_API_URL). Sin él, o si falla, se usa la clave del usuario (BYOK). */
import { ApiError, createClient, type Provider } from '../packages/contract/src/client';
import { timeoutSignal } from './abort';
import type { Interval } from './binance';
import type { Candle } from './indicators';
import { stockParts } from './stockSymbol';
import { PermanentError } from './twelvedata';
import { getKey } from './keys';

const TIMEOUT_MS = 20_000;
const DAILY_UP: readonly string[] = ['1d', '1w', '1M', '1y'];
/** Repetir la petición no cambia estas respuestas. */
const PERMANENT: readonly string[] = ['bad_request', 'not_found', 'plan_restricted', 'not_configured', 'forbidden'];

export const apiUrl = (): string => import.meta.env.VITE_API_URL ?? '';

/** Lo escribe cada usuario en Ajustes: metido en la build, cualquiera podría extraerlo. */
export const API_TOKEN_STORAGE = 'kairos:api:token';
export const apiToken = (): string => getKey(API_TOKEN_STORAGE);

/** Cripto va directa a Binance: es pública y el backend no aporta nada. */
export const usesApi = (symbol: string): boolean => apiUrl() !== '' && stockParts(symbol) !== null;

function providers(symbol: string, interval: Interval): Provider[] {
  const canada = stockParts(symbol)?.country === 'Canada';
  return canada && DAILY_UP.includes(interval) ? ['eodhd', 'alphavantage'] : ['twelvedata'];
}

async function firstOf<T>(list: Provider[], call: (provider: Provider) => Promise<T>, signal?: AbortSignal): Promise<T> {
  let failure: unknown;
  for (const provider of list) {
    try {
      return await call(provider);
    } catch (e) {
      failure = e;
      if (signal?.aborted) break;
    }
  }
  if (failure instanceof ApiError && PERMANENT.includes(failure.code)) throw new PermanentError(failure.message);
  throw failure;
}

const client = () => createClient({ baseUrl: apiUrl(), apiToken: apiToken() });

export function apiCandles(symbol: string, interval: Interval, limit: number, before?: number, signal?: AbortSignal): Promise<Candle[]> {
  return firstOf(
    providers(symbol, interval),
    (provider) =>
      client().candles(
        { provider, symbol, interval, limit: Math.min(limit, 1000), ...(before !== undefined && { before }) },
        timeoutSignal(TIMEOUT_MS, signal),
      ),
    signal,
  );
}

export function apiQuote(symbol: string, signal?: AbortSignal) {
  return firstOf(
    providers(symbol, '1d'),
    async (provider) => ({ ...(await client().quote({ provider, symbol }, timeoutSignal(TIMEOUT_MS, signal))), provider }),
    signal,
  );
}

/** La API primero; si falla y hay clave propia, se usa esa. */
export async function withFallback<T>(api: () => Promise<T>, own: (() => Promise<T>) | null, signal?: AbortSignal): Promise<T> {
  try {
    return await api();
  } catch (e) {
    if (signal?.aborted || !own) throw e;
    return own();
  }
}
