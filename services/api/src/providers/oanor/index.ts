import { stockParts } from '../../../../../src/stockSymbol';
import { getJson, requireKey, ServiceError, type Adapter, type AdapterOptions } from '../common';
import { withYearly } from '../yearly';
import { AE } from './ae';
import { HK } from './hk';
import { NZ } from './nz';
import type { OanorGet, OanorMarket } from './types';
import { ZA } from './za';

const BASE = 'https://api.oanor.com';
const MARKETS: readonly OanorMarket[] = [AE, ZA, HK, NZ];

export function createOanor(options: AdapterOptions, markets: readonly OanorMarket[] = MARKETS): Adapter {
  const get: OanorGet = async (api, path, params = {}) => {
    const headers = { 'x-oanor-key': requireKey('oanor', options.key) };
    const body = (await getJson('oanor', `${BASE}/${api}/${path}?${new URLSearchParams(params)}`, options, headers)) as {
      success?: boolean;
      data?: unknown;
    } | null;
    if (!body?.success) throw new ServiceError('upstream_error', 'oanor devolvió una respuesta no válida');
    return body.data;
  };

  const target = (symbol: string): { market: OanorMarket; ticker: string } => {
    const ticker = stockParts(symbol)?.ticker;
    const market = markets.find((m) => symbol.startsWith(`${m.prefix}:`));
    if (!market || !ticker) throw new ServiceError('bad_request', 'oanor: mercado no disponible');
    return { market, ticker };
  };
  const missing = () => new ServiceError('plan_restricted', 'oanor no ofrece este dato en este mercado');

  return withYearly({
    id: 'oanor',

    async search(query) {
      const results = await Promise.allSettled(markets.map(async (m) => (await m.search?.(query, get)) ?? []));
      const found = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      const failed = results.find((r) => r.status === 'rejected');
      // Un mercado caído no tapa los demás; sin ningún resultado, se informa del fallo.
      if (failed && found.length === 0) throw failed.reason;
      return found;
    },

    async quote(symbol) {
      const { market, ticker } = target(symbol);
      if (!market.quote) throw missing();
      return market.quote(ticker, get);
    },

    async candles(request) {
      const { market, ticker } = target(request.symbol);
      if (!market.candles) throw missing();
      return market.candles(ticker, request, get);
    },
  });
}
