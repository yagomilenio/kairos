import { parseSeries, parseStockSearch, seriesUrl, TWELVE_REST } from '../../../../src/twelvedata';
import { stockParts } from '../../../../src/stockSymbol';
import { getJson, requireKey, ServiceError, type Adapter, type AdapterOptions } from './common';
import { withYearly } from './yearly';

const BASE = 'https://api.twelvedata.com';

/** Twelve Data responde muchos errores con HTTP 200 y el código en el cuerpo. */
function checked(body: unknown): unknown {
  const b = body as { status?: string; code?: number } | null;
  if (b?.status !== 'error') return body;
  if (b.code === 401) throw new ServiceError('not_configured', 'Twelve Data rechaza la clave del servidor');
  if (b.code === 403) throw new ServiceError('plan_restricted', 'El plan de Twelve Data no incluye este dato');
  if (b.code === 429) throw new ServiceError('quota_exceeded', 'Sin cuota de Twelve Data');
  if (b.code === 400 || b.code === 404) throw new ServiceError('no_data', 'Twelve Data no tiene datos para este símbolo');
  throw new ServiceError('upstream_error', 'Twelve Data respondió con un error');
}

export function createTwelveData(options: AdapterOptions): Adapter {
  const get = async (url: string) => checked(await getJson('Twelve Data', url, options));
  const key = () => requireKey('Twelve Data', options.key);
  const validate = (symbol: string) => {
    const parts = stockParts(symbol);
    if (!parts) throw new ServiceError('bad_request', 'Símbolo de acción no válido: usa el prefijo de su mercado, como US: o ES:');
    return parts;
  };

  return withYearly({
    id: 'twelvedata',

    async search(query) {
      const p = new URLSearchParams({ symbol: query, outputsize: '30', apikey: key() });
      return parseStockSearch(await get(`${BASE}/symbol_search?${p}`)).map((m) => ({
        provider: 'twelvedata' as const,
        symbol: m.symbol,
        name: m.name,
        exchange: m.exchange,
      }));
    },

    async quote(symbol) {
      const parts = validate(symbol);
      const p = new URLSearchParams({ symbol: parts.ticker, country: parts.country, apikey: key() });
      if (parts.exchange) p.set('exchange', parts.exchange);
      const body = (await get(`${BASE}/quote?${p}`)) as Record<string, unknown> | null;
      const price = Number(body?.close);
      const time = Number(body?.timestamp);
      if (!body?.close || !Number.isFinite(price) || !Number.isFinite(time)) {
        throw new ServiceError('no_data', 'Twelve Data no tiene precio para este símbolo');
      }
      const change = Number(body.percent_change);
      const range: { open?: number; high?: number; low?: number; previousClose?: number } = {};
      for (const [field, raw] of [['open', body.open], ['high', body.high], ['low', body.low], ['previousClose', body.previous_close]] as const) {
        const value = Number(raw);
        if (raw && Number.isFinite(value)) range[field] = value;
      }
      return {
        ...range,
        price,
        time: time * 1000,
        ...(typeof body.currency === 'string' && { currency: body.currency }),
        ...(Number.isFinite(change) && { changePercent: change }),
      };
    },

    async candles({ symbol, interval, limit, before }) {
      validate(symbol);
      let url: string;
      try {
        url = seriesUrl(symbol, interval, key(), limit, before === undefined ? undefined : before - 1000).replace(TWELVE_REST, BASE);
      } catch (error) {
        if (error instanceof ServiceError) throw error;
        throw new ServiceError('bad_request', `Twelve Data no ofrece velas de ${interval}`);
      }
      const candles = parseSeries(await get(url)).filter((c) => before === undefined || c.time < before);
      if (candles.length === 0 && before === undefined) throw new ServiceError('no_data', 'Twelve Data no tiene precios para este símbolo');
      return candles;
    },
  });
}
