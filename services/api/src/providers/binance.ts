import { BINANCE_REST, klinesUrl, parseKline, type RawKline } from '../../../../src/binance';
import { getJson, ServiceError, type Adapter, type AdapterOptions } from './common';
import { withYearly } from './yearly';

// BINANCE_REST es la ruta del relé para la app: el servidor tiene que llamar a Binance directamente.
const BASE = 'https://data-api.binance.vision';
const SYMBOL_RE = /^[A-Z0-9]{5,20}$/;
const SYMBOLS_TTL_MS = 3_600_000;

interface ExchangeSymbol {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  status: string;
}

export function createBinance(options: AdapterOptions = {}): Adapter {
  const now = options.now ?? Date.now;
  const request: typeof fetch = async (input, init) => {
    const res = await (options.fetch ?? fetch)(input, init);
    // 418 es el bloqueo temporal de IP por exceso de peticiones.
    if (res.status === 418) throw new ServiceError('quota_exceeded', 'Sin cuota de Binance');
    if (res.status === 400) {
      const body = (await res.clone().json().catch(() => null)) as { code?: number } | null;
      if (body?.code === -1121) throw new ServiceError('not_found', 'Binance no conoce el símbolo');
    }
    return res;
  };
  // getJson convierte cualquier excepción de fetch en upstream_error: se conserva la original.
  const get = async (url: string) => {
    let failure: ServiceError | undefined;
    const tracked: typeof fetch = (input, init) =>
      request(input, init).catch((error: unknown) => {
        if (error instanceof ServiceError) failure = error;
        throw error;
      });
    try {
      return await getJson('Binance', url, { ...options, fetch: tracked });
    } catch (error) {
      throw failure ?? error;
    }
  };
  const validate = (symbol: string) => {
    if (!SYMBOL_RE.test(symbol)) throw new ServiceError('bad_request', 'Símbolo de cripto no válido');
    return symbol;
  };

  let symbols: { at: number; rows: ExchangeSymbol[] } | undefined;

  return withYearly({
    id: 'binance',

    async search(query) {
      if (!symbols || now() - symbols.at > SYMBOLS_TTL_MS) {
        const body = (await get(`${BASE}/api/v3/exchangeInfo`)) as { symbols?: ExchangeSymbol[] } | null;
        if (!body?.symbols) throw new ServiceError('upstream_error', 'Binance devolvió una respuesta no válida');
        symbols = { at: now(), rows: body.symbols };
      }
      const q = query.trim().toUpperCase();
      return symbols.rows
        .filter((s) => s.status === 'TRADING' && s.symbol.includes(q))
        .sort((a, b) => Number(b.symbol.startsWith(q)) - Number(a.symbol.startsWith(q)))
        .slice(0, 30)
        .map((s) => ({
          provider: 'binance' as const,
          symbol: s.symbol,
          name: `${s.baseAsset}/${s.quoteAsset}`,
          exchange: 'Binance',
        }));
    },

    async quote(symbol) {
      const p = new URLSearchParams({ symbol: validate(symbol) });
      const body = (await get(`${BASE}/api/v3/ticker/24hr?${p}`)) as Record<string, unknown> | null;
      const price = Number(body?.lastPrice);
      const time = Number(body?.closeTime);
      if (!body?.lastPrice || !Number.isFinite(price) || !Number.isFinite(time)) {
        throw new ServiceError('no_data', 'Binance no tiene precio para este símbolo');
      }
      const change = Number(body.priceChangePercent);
      return { price, time, ...(Number.isFinite(change) && { changePercent: change }) };
    },

    async candles({ symbol, interval, limit, before }) {
      const url = klinesUrl(validate(symbol), interval, limit, before === undefined ? undefined : before - 1).replace(BINANCE_REST, BASE);
      const rows = await get(url);
      if (!Array.isArray(rows)) throw new ServiceError('upstream_error', 'Binance devolvió una respuesta no válida');
      if (rows.length === 0 && before === undefined) throw new ServiceError('no_data', 'Binance no tiene precios para este símbolo');
      return (rows as RawKline[]).map(parseKline);
    },
  });
}
