import { parseAlphaSeries, periodStart, TransientError } from '../../../../src/alphavantage';
import { stockParts } from '../../../../src/stockSymbol';
import { getJson, requireKey, ServiceError, type Adapter, type AdapterOptions } from './common';
import { withYearly } from './yearly';

const ALPHA_URL = 'https://www.alphavantage.co/query';
const TTL_MS = 6 * 3_600_000;
const ERROR_TTL_MS = 3_600_000;
const SHORT_TTL_MS = 5 * 60_000;
const FUNCTIONS: Record<string, string> = { '1d': 'TIME_SERIES_DAILY', '1w': 'TIME_SERIES_WEEKLY', '1M': 'TIME_SERIES_MONTHLY' };

/** El texto del proveedor puede traer la clave: solo se usa para clasificar, nunca se devuelve. */
function classify(error: unknown): ServiceError {
  if (error instanceof ServiceError) return error;
  const text = error instanceof Error ? error.message : '';
  if (/premium/i.test(text)) return new ServiceError('plan_restricted', 'El plan de Alpha Vantage no incluye este dato');
  if (error instanceof TransientError || /consultas de hoy|rate limit/i.test(text)) return new ServiceError('quota_exceeded', 'Sin cuota de Alpha Vantage');
  if (/no reconoce/.test(text)) return new ServiceError('not_found', 'Alpha Vantage no conoce el símbolo');
  if (/no tiene datos/.test(text)) return new ServiceError('no_data', 'Alpha Vantage no tiene datos de este símbolo');
  return new ServiceError('upstream_error', 'Alpha Vantage respondió con un error');
}

/** Toronto (TSX): solo diario, semanal y mensual, con 25 consultas al día para todo el servidor. */
export function createAlphaVantage(options: AdapterOptions): Adapter {
  const now = options.now ?? Date.now;
  // Guarda la promesa, también si falla: cada intento gasta cupo.
  const cache = new Map<string, { until: number; value: Promise<unknown> }>();

  function cached<T>(params: Record<string, string>, parse: (body: unknown) => T): Promise<T> {
    const key = requireKey('Alpha Vantage', options.key);
    const id = JSON.stringify(params);
    const hit = cache.get(id);
    if (hit && now() < hit.until) return hit.value as Promise<T>;
    const value = getJson('Alpha Vantage', `${ALPHA_URL}?${new URLSearchParams({ ...params, apikey: key })}`, options)
      .then(parse)
      .catch((error: unknown) => {
        const failure = classify(error);
        const short = failure.code === 'upstream_error' || error instanceof TransientError;
        entry.until = now() + (short ? SHORT_TTL_MS : ERROR_TTL_MS);
        throw failure;
      });
    const entry = { until: now() + TTL_MS, value };
    cache.set(id, entry);
    return value;
  }

  const series = (symbol: string, interval: string) => {
    const parts = stockParts(symbol);
    if (parts?.country !== 'Canada') throw new ServiceError('bad_request', 'Alpha Vantage solo sirve símbolos CA:');
    const fn = FUNCTIONS[interval];
    if (!fn) throw new ServiceError('bad_request', `Alpha Vantage no ofrece velas de ${interval}`);
    return cached({ function: fn, symbol: `${parts.ticker.replace(/\./g, '-')}.TRT` }, parseAlphaSeries);
  };

  return withYearly({
    id: 'alphavantage',

    async search(query) {
      return cached({ function: 'SYMBOL_SEARCH', keywords: query.trim().toUpperCase() }, (body) => {
        const b = body as { bestMatches?: Record<string, string>[]; Information?: string; Note?: string } | null;
        if (!b?.bestMatches) throw new Error(b?.Information ?? b?.Note ?? '');
        return b.bestMatches
          .filter((m) => m['1. symbol']?.endsWith('.TRT'))
          .map((m) => ({
            provider: 'alphavantage' as const,
            symbol: `CA:${m['1. symbol']!.slice(0, -4).replace(/-/g, '.')}`,
            name: m['2. name'] ?? '',
            exchange: 'TSX',
            currency: 'CAD',
          }));
      });
    },

    async quote(symbol) {
      const rows = await series(symbol, '1d');
      const last = rows.at(-1)!;
      const previous = rows.at(-2);
      return {
        price: last.close,
        time: last.time,
        currency: 'CAD',
        ...(previous?.close && { changePercent: (last.close / previous.close - 1) * 100 }),
      };
    },

    async candles({ symbol, interval, limit, before }) {
      const rows = await series(symbol, interval);
      return rows
        .map((c) => ({ ...c, time: periodStart(c.time, interval) }))
        .filter((c) => before === undefined || c.time < before)
        .slice(-limit);
    },
  });
}
