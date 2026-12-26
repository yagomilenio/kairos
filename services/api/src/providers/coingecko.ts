import { COINGECKO_REST } from '../../../../src/coingecko';
import { getJson, ServiceError, type Adapter, type AdapterOptions } from './common';

const ID_RE = /^[a-z0-9-]{1,40}$/;

/** El símbolo es el id de CoinGecko (bitcoin), porque el ticker no es único. La clave demo es opcional. */
export function createCoinGecko(options: AdapterOptions = {}): Adapter {
  const get = (url: string) => getJson('CoinGecko', url, options, options.key ? { 'x-cg-demo-api-key': options.key } : undefined);

  return {
    id: 'coingecko',

    async search(query) {
      const body = (await get(`${COINGECKO_REST}/search?${new URLSearchParams({ query })}`)) as {
        coins?: { id: string; name: string; symbol: string }[];
      } | null;
      if (!body?.coins) throw new ServiceError('upstream_error', 'CoinGecko devolvió una respuesta no válida');
      return body.coins.slice(0, 30).map((c) => ({ provider: 'coingecko' as const, symbol: c.id, name: `${c.name} (${c.symbol.toUpperCase()})` }));
    },

    async quote(symbol) {
      if (!ID_RE.test(symbol)) throw new ServiceError('bad_request', 'Id de CoinGecko no válido');
      const p = new URLSearchParams({ ids: symbol, vs_currencies: 'usd', include_24hr_change: 'true', include_last_updated_at: 'true' });
      const body = (await get(`${COINGECKO_REST}/simple/price?${p}`)) as Record<string, Record<string, unknown>> | null;
      const row = body?.[symbol];
      if (!row) throw new ServiceError('not_found', 'CoinGecko no conoce el símbolo');
      const { usd, usd_24h_change: change, last_updated_at: at } = row;
      if (typeof usd !== 'number' || typeof at !== 'number') throw new ServiceError('no_data', 'CoinGecko no tiene precio para este símbolo');
      return { price: usd, time: at * 1000, currency: 'USD', ...(typeof change === 'number' && { changePercent: change }) };
    },

    async candles() {
      throw new ServiceError('bad_request', 'CoinGecko no ofrece velas: usa binance');
    },
  };
}
