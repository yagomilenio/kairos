import { describe, expect, it } from 'vitest';
import { baseAsset, CACHE_TTL_MS, getMarkets, MARKETS_CHUNK, parseMarket, pickBySymbol, type CoinMarket, type MarketsFetcher } from './coingecko';

const coin = (symbol: string, rank: number | null, extra: Partial<CoinMarket> = {}): CoinMarket => ({
  id: `${symbol}-${rank}`,
  symbol,
  name: symbol,
  marketCap: 1000,
  rank,
  fdv: null,
  circulatingSupply: 10,
  totalSupply: 10,
  maxSupply: null,
  ath: null,
  atl: null,
  ...extra,
});

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('baseAsset', () => {
  it('quita el activo de cotización', () => {
    expect(baseAsset('BTCUSDT')).toBe('BTC');
    expect(baseAsset('ethbtc')).toBe('ETH');
    expect(baseAsset('SOLFDUSD')).toBe('SOL');
    expect(baseAsset('BNBUSDC')).toBe('BNB');
  });
  it('gana el sufijo más largo y la base no puede quedar vacía', () => {
    expect(baseAsset('USDCUSDT')).toBe('USDC');
    expect(baseAsset('USDT')).toBeNull();
  });
  it('null si no hay cotización conocida', () => {
    expect(baseAsset('FOOBAR')).toBeNull();
  });
});

describe('parseMarket', () => {
  it('mapea los campos de coins/markets', () => {
    const c = parseMarket({ id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', market_cap: 9e11, market_cap_rank: 1, circulating_supply: 2e7, max_supply: 21e6, total_supply: 2e7, fully_diluted_valuation: 9.4e11, ath: 126080, atl: 67.81 })!;
    expect(c).toMatchObject({ id: 'bitcoin', symbol: 'btc', rank: 1, maxSupply: 21e6, fdv: 9.4e11 });
  });
  it('max_supply null (ilimitado) queda en null y los no numéricos también', () => {
    const c = parseMarket({ id: 'ethereum', symbol: 'eth', max_supply: null, market_cap: 'x' })!;
    expect(c.maxSupply).toBeNull();
    expect(c.marketCap).toBeNull();
  });
  it('rechaza filas sin id o símbolo', () => {
    expect(parseMarket({ symbol: 'x' })).toBeNull();
    expect(parseMarket(null)).toBeNull();
  });
});

describe('pickBySymbol', () => {
  it('con tickers repetidos elige el de menor ranking', () => {
    const r = pickBySymbol([coin('uni', 900), coin('uni', 20), coin('uni', 300)]);
    expect(r.uni.rank).toBe(20);
  });
  it('un ranking numérico gana a uno ausente, en cualquier orden', () => {
    expect(pickBySymbol([coin('x', null), coin('x', 500)]).x.rank).toBe(500);
    expect(pickBySymbol([coin('x', 500), coin('x', null)]).x.rank).toBe(500);
  });
});

describe('getMarkets (caché)', () => {
  const NOW = 1_000_000;
  const counting = (rows: CoinMarket[]) => {
    const calls: string[][] = [];
    const f: MarketsFetcher = async (bases) => {
      calls.push(bases);
      return rows;
    };
    return { f, calls };
  };

  it('pide lo que falta, cachea y no repite dentro del TTL', async () => {
    const store = memStore();
    const { f, calls } = counting([coin('btc', 1), coin('eth', 2)]);
    const a = await getMarkets(store, ['BTC', 'eth'], NOW, f);
    expect(a.data.BTC?.rank).toBe(1);
    expect(a.data.ETH?.rank).toBe(2);
    await getMarkets(store, ['BTC', 'ETH'], NOW + CACHE_TTL_MS - 1, f);
    expect(calls).toHaveLength(1);
  });

  it('vuelve a pedir tras caducar el TTL', async () => {
    const store = memStore();
    const { f, calls } = counting([coin('btc', 1)]);
    await getMarkets(store, ['BTC'], NOW, f);
    await getMarkets(store, ['BTC'], NOW + CACHE_TTL_MS, f);
    expect(calls).toHaveLength(2);
  });

  it('un símbolo desconocido se cachea como null y no se reintenta', async () => {
    const store = memStore();
    const { f, calls } = counting([coin('btc', 1)]);
    const a = await getMarkets(store, ['BTC', 'ZZZ'], NOW, f);
    expect(a.data.ZZZ).toBeNull();
    await getMarkets(store, ['ZZZ'], NOW + 1, f);
    expect(calls).toHaveLength(1);
  });

  it('divide en lotes de MARKETS_CHUNK', async () => {
    const store = memStore();
    const { f, calls } = counting([]);
    const bases = Array.from({ length: MARKETS_CHUNK + 5 }, (_, i) => `C${i}`);
    await getMarkets(store, bases, NOW, f);
    expect(calls.map((c) => c.length)).toEqual([MARKETS_CHUNK, 5]);
  });

  it('si falla la petición devuelve lo cacheado caducado y el error; sin caché, sin dato', async () => {
    const store = memStore();
    await getMarkets(store, ['BTC'], NOW, async () => [coin('btc', 1)]);
    const failing: MarketsFetcher = async () => {
      throw new Error('CoinGecko 429');
    };
    const r = await getMarkets(store, ['BTC', 'ETH'], NOW + CACHE_TTL_MS + 1, failing);
    expect(r.error).toBe('CoinGecko 429');
    expect(r.data.BTC?.rank).toBe(1);
    expect('ETH' in r.data).toBe(false);
  });

  it('una caché corrupta se ignora', async () => {
    const store = memStore();
    store.setItem('kairos:coingecko-cache', '{no es json');
    const { f } = counting([coin('btc', 1)]);
    const r = await getMarkets(store, ['BTC'], NOW, f);
    expect(r.data.BTC?.rank).toBe(1);
  });
});
