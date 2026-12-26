import { stockParts } from '../../../../src/stockSymbol';
import { getJson, requireKey, ServiceError, type Adapter, type AdapterOptions } from './common';

const BASE = 'https://eodhd.com/api';
const PERIODS: Partial<Record<string, string>> = { '1d': 'd', '1w': 'w', '1M': 'm' };

function torontoCode(symbol: string): string {
  const parts = stockParts(symbol);
  if (parts?.country !== 'Canada') throw new ServiceError('bad_request', 'EODHD solo se usa para Toronto (CA:)');
  return `${parts.ticker}.TO`;
}

export function createEodhd(options: AdapterOptions): Adapter {
  const url = (path: string, params: Record<string, string> = {}): string => {
    const p = new URLSearchParams({ ...params, api_token: requireKey('EODHD', options.key), fmt: 'json' });
    return `${BASE}/${path}?${p}`;
  };

  return {
    id: 'eodhd',

    async search(query) {
      const rows = await getJson('EODHD', url(`search/${encodeURIComponent(query)}`, { limit: '30' }), options);
      if (!Array.isArray(rows)) throw new ServiceError('upstream_error', 'EODHD devolvió una respuesta no válida');
      return (rows as Record<string, unknown>[])
        .filter((r) => r.Exchange === 'TO' && stockParts(`CA:${r.Code}`))
        .map((r) => ({
          provider: 'eodhd' as const,
          symbol: `CA:${r.Code}`,
          name: String(r.Name ?? r.Code),
          exchange: 'TSX',
          ...(typeof r.Type === 'string' && { type: r.Type }),
          ...(typeof r.Currency === 'string' && { currency: r.Currency }),
        }));
    },

    async quote(symbol) {
      const body = (await getJson('EODHD', url(`real-time/${torontoCode(symbol)}`), options)) as Record<string, unknown> | null;
      const price = body?.close;
      const time = body?.timestamp;
      // Sin datos, EODHD responde 200 con "NA" en los campos.
      if (typeof price !== 'number' || typeof time !== 'number') throw new ServiceError('no_data', 'EODHD no tiene precio para este símbolo');
      return {
        price,
        time: time * 1000,
        currency: 'CAD',
        ...(typeof body?.change_p === 'number' && { changePercent: body.change_p }),
      };
    },

    async candles({ symbol, interval, limit, before }) {
      const period = PERIODS[interval];
      if (!period) throw new ServiceError('plan_restricted', 'El plan gratuito de EODHD no incluye intradía: solo 1d, 1w y 1M');
      const params: Record<string, string> = { period };
      if (before !== undefined) params.to = new Date(before - 86_400_000).toISOString().slice(0, 10);
      const rows = await getJson('EODHD', url(`eod/${torontoCode(symbol)}`, params), options);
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
  };
}
