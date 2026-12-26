import { describe, expect, it } from 'vitest';
import { parseMarkets, searchMarkets } from './search';

const row = (symbol: string, quoteVolume: number, openPrice = 100, lastPrice = 110) => ({
  symbol,
  openPrice: String(openPrice),
  lastPrice: String(lastPrice),
  quoteVolume: String(quoteVolume),
});

const markets = parseMarkets([
  row('BTCEUR', 900),
  row('BTCUSDT', 500),
  row('ETHUSDT', 800),
  row('ETHBTC', 50),
  row('WBTCUSDT', 10),
  row('SOLUSDT', 300),
  row('OLDUSDT', 0),
  row('BTCXYZ', 5),
]);

const symbols = (q: string) => searchMarkets(markets, q).map((m) => m.symbol);

describe('parseMarkets', () => {
  it('separa base y cotización y calcula el cambio', () => {
    const btc = markets.find((m) => m.symbol === 'BTCUSDT');
    expect(btc).toMatchObject({ base: 'BTC', quote: 'USDT', price: 110 });
    expect(btc?.changePct).toBeCloseTo(10);
  });

  it('descarta pares sin volumen o con cotización desconocida', () => {
    expect(markets.map((m) => m.symbol)).not.toContain('OLDUSDT');
    expect(markets.map((m) => m.symbol)).not.toContain('BTCXYZ');
  });
});

describe('searchMarkets', () => {
  it('prioriza la base exacta y la cotización USDT', () => {
    expect(symbols('btc').slice(0, 3)).toEqual(['BTCUSDT', 'BTCEUR', 'WBTCUSDT']);
  });

  it('encuentra por nombre y admite separadores', () => {
    expect(symbols('bitcoin')[0]).toBe('BTCUSDT');
    expect(symbols('eth/btc')[0]).toBe('ETHBTC');
  });

  it('sin texto ofrece los pares USDT con más volumen', () => {
    expect(symbols('')).toEqual(['ETHUSDT', 'BTCUSDT', 'SOLUSDT', 'WBTCUSDT']);
  });

  it('respeta la cotización preferida', () => {
    expect(searchMarkets(markets, 'btc', 8, 'EUR')[0]?.symbol).toBe('BTCEUR');
    expect(searchMarkets(markets, '', 8, 'EUR').map((m) => m.symbol)).toEqual(['BTCEUR']);
  });

  it('no devuelve nada si no hay coincidencias', () => {
    expect(symbols('zzz')).toEqual([]);
  });
});
