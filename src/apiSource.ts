/** Acciones a través de la API (VITE_API_URL): las claves de proveedor las pone el servidor. */
import { ApiError, createClient, type Provider } from '../packages/contract/src/client';
import { timeoutSignal } from './abort';
import type { Interval } from './binance';
import type { Candle } from './indicators';
import { stockParts } from './stockSymbol';
import { PermanentError, TWELVE_KEY_STORAGE } from './twelvedata';
import { usesAlpha } from './alphavantage';
import { usesSahmk } from './sahmk';
import { usesIndian } from './indianapi';
import { isSparceroSymbol } from './sparcero';
import { usesEodhdHistory } from './eodhdHistory';
import { getKey } from './keys';
import { usesOanor } from './oanor';
import { apiUrl } from './apiTransport';

const TIMEOUT_MS = 20_000;
const DAILY_UP: readonly string[] = ['1d', '1w', '1M', '1y'];
/** Repetir la petición no cambia estas respuestas. */
const PERMANENT: readonly string[] = ['bad_request', 'not_found', 'plan_restricted', 'not_configured', 'forbidden'];

export { apiUrl };

/** Cripto va directa a Binance: es pública y el backend no aporta nada. */
export const usesApi = (symbol: string): boolean =>
  // con clave propia se va por el relé, que la respeta
  apiUrl() !== '' && stockParts(symbol) !== null && !getKey(TWELVE_KEY_STORAGE) && !usesAlpha(symbol) && !usesSahmk(symbol) && !usesIndian(symbol) && !isSparceroSymbol(symbol) && !usesOanor(symbol) && !usesEodhdHistory(symbol);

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

const client = () => createClient({ baseUrl: apiUrl() });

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

export function apiQuote(symbol: string, signal?: AbortSignal, only?: Provider) {
  return firstOf(
    only ? [only] : providers(symbol, '1d'),
    async (provider) => ({ ...(await client().quote({ provider, symbol }, timeoutSignal(TIMEOUT_MS, signal))), provider }),
    signal,
  );
}
