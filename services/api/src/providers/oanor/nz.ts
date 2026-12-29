import { stockParts } from '../../../../../src/stockSymbol';
import { ServiceError } from '../common';
import type { OanorMarket } from './types';

const API = 'newzealand-stock-api';

interface Row {
  symbol?: unknown;
  name?: unknown;
  found?: unknown;
  last?: unknown;
  change_pct?: unknown;
  open?: unknown;
  high?: unknown;
  low?: unknown;
  market_time?: unknown;
}

function rows(list: unknown): Row[] {
  if (!Array.isArray(list)) throw new ServiceError('upstream_error', 'oanor devolvió una respuesta no válida');
  return list as Row[];
}

export const NZ: OanorMarket = {
  prefix: 'NZ',
  exchange: 'NZX',
  currency: 'NZD',

  async quote(ticker, get) {
    const data = (await get(API, 'v1/quote', { symbols: ticker })) as { quotes?: unknown } | null;
    const row = rows(data?.quotes).find((r) => r.symbol === ticker);
    // Un símbolo inexistente llega con 200 y `found: false`.
    if (!row || row.found === false) throw new ServiceError('not_found', 'oanor no conoce el símbolo');
    const price = row.last;
    const time = typeof row.market_time === 'string' ? Date.parse(row.market_time) : NaN;
    if (typeof price !== 'number' || !Number.isFinite(time)) throw new ServiceError('no_data', 'oanor no tiene precio para este símbolo');
    return {
      price,
      time,
      currency: NZ.currency,
      ...(typeof row.change_pct === 'number' && { changePercent: row.change_pct }),
      ...(typeof row.open === 'number' && { open: row.open }),
      ...(typeof row.high === 'number' && { high: row.high }),
      ...(typeof row.low === 'number' && { low: row.low }),
    };
  },

  // La API no tiene buscador: se filtra la clasificación, que da como mucho los 100 mayores.
  async search(query, get) {
    const data = (await get(API, 'v1/screener', { sort: 'market_cap', order: 'desc', limit: '100' })) as { results?: unknown } | null;
    const wanted = query.trim().toLowerCase();
    return rows(data?.results).flatMap((r) => {
      const { symbol: ticker, name } = r;
      if (typeof ticker !== 'string' || typeof name !== 'string') return [];
      const symbol = `${NZ.prefix}:${ticker}`;
      if (!stockParts(symbol) || !`${ticker} ${name}`.toLowerCase().includes(wanted)) return [];
      return [{ provider: 'oanor' as const, symbol, name, exchange: NZ.exchange, currency: NZ.currency }];
    });
  },
};
