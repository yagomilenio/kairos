import { stockParts } from '../../../../src/stockSymbol';
import { getJson, requireKey, ServiceError, type Adapter, type AdapterOptions } from './common';
import { withYearly } from './yearly';

const BASE = 'https://eodhd.com/api';
const PERIODS: Partial<Record<string, string>> = { '1d': 'd', '1w': 'w', '1M': 'm' };
const XETRA_RE = /^DE:([A-Z0-9]{1,10})$/;

interface Market {
  /** Sufijo de EODHD y nombre de la bolsa que se enseña. */
  code: string;
  exchange: string;
  currency: string;
  prefix: string;
  ticker(symbol: string): string | null;
}

const TORONTO: Market = {
  code: 'TO',
  exchange: 'TSX',
  currency: 'CAD',
  prefix: 'CA:',
  ticker: (symbol) => {
    const parts = stockParts(symbol);
    return parts?.country === 'Canada' ? parts.ticker : null;
  },
};

/** Aparcado: solo probado con respuestas simuladas, el servidor no lo registra hasta tener una clave real. */
export const XETRA: Market = {
  code: 'XETRA',
  exchange: 'XETRA',
  currency: 'EUR',
  prefix: 'DE:',
  ticker: (symbol) => XETRA_RE.exec(symbol)?.[1] ?? null,
};

export function createEodhd(options: AdapterOptions, market: Market = TORONTO): Adapter {
  const url = (path: string, params: Record<string, string> = {}): string => {
    const p = new URLSearchParams({ ...params, api_token: requireKey('EODHD', options.key), fmt: 'json' });
    return `${BASE}/${path}?${p}`;
  };
  const code = (symbol: string): string => {
    const ticker = market.ticker(symbol);
    if (!ticker) throw new ServiceError('bad_request', `EODHD: se esperaba un símbolo ${market.prefix}`);
    return `${ticker}.${market.code}`;
  };

  return withYearly({
    id: 'eodhd',

    async search(query) {
      const rows = await getJson('EODHD', url(`search/${encodeURIComponent(query)}`, { limit: '30' }), options);
      if (!Array.isArray(rows)) throw new ServiceError('upstream_error', 'EODHD devolvió una respuesta no válida');
      return (rows as Record<string, unknown>[])
        .filter((r) => r.Exchange === market.code && market.ticker(`${market.prefix}${r.Code}`))
        .map((r) => ({
          provider: 'eodhd' as const,
          symbol: `${market.prefix}${r.Code}`,
          name: String(r.Name ?? r.Code),
          exchange: market.exchange,
          ...(typeof r.Type === 'string' && { type: r.Type }),
          ...(typeof r.Currency === 'string' && { currency: r.Currency }),
        }));
    },

    async quote(symbol) {
      const body = (await getJson('EODHD', url(`real-time/${code(symbol)}`), options)) as Record<string, unknown> | null;
      const price = body?.close;
      const time = body?.timestamp;
      // Sin datos, EODHD responde 200 con "NA" en los campos.
      if (typeof price !== 'number' || typeof time !== 'number') throw new ServiceError('no_data', 'EODHD no tiene precio para este símbolo');
      return {
        price,
        time: time * 1000,
        currency: market.currency,
        ...(typeof body?.change_p === 'number' && { changePercent: body.change_p }),
        ...(typeof body?.open === 'number' && { open: body.open }),
        ...(typeof body?.high === 'number' && { high: body.high }),
        ...(typeof body?.low === 'number' && { low: body.low }),
        ...(typeof body?.previousClose === 'number' && { previousClose: body.previousClose }),
      };
    },

    async candles({ symbol, interval, limit, before }) {
      const period = PERIODS[interval];
      if (!period) throw new ServiceError('plan_restricted', 'El plan gratuito de EODHD no incluye intradía: solo 1d, 1w, 1M y 1y');
      const params: Record<string, string> = { period };
      if (before !== undefined) params.to = new Date(before - 86_400_000).toISOString().slice(0, 10);
      const rows = await getJson('EODHD', url(`eod/${code(symbol)}`, params), options);
      if (!Array.isArray(rows)) throw new ServiceError('upstream_error', 'EODHD devolvió una respuesta no válida');
      const candles = (rows as Record<string, unknown>[]).flatMap((r) => {
        const time = Date.parse(`${r.date}T00:00:00Z`);
        const { open, high, low, close, volume } = r;
        if (!Number.isFinite(time) || typeof open !== 'number' || typeof high !== 'number' || typeof low !== 'number' || typeof close !== 'number') return [];
        if (before !== undefined && time >= before) return [];
        return [{ time, open, high, low, close, volume: typeof volume === 'number' ? volume : 0 }];
      });
      if (candles.length === 0 && before === undefined) throw new ServiceError('no_data', 'EODHD no tiene precios para este símbolo');
      return candles.slice(-limit);
    },
  });
}
