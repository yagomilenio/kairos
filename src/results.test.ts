import { describe, expect, it } from 'vitest';
import { mergeResults, POPULAR_STOCKS } from './results';

const btc = { symbol: 'BTCUSDT', base: 'BTC', quote: 'USDT', price: 1, changePct: 0, quoteVolume: 1 };

describe('mergeResults', () => {
  it('pone las criptos primero si no hay ticker exacto', () => {
    expect(mergeResults([btc], POPULAR_STOCKS, '')[0].symbol).toBe('BTCUSDT');
  });
  it('pone la acción primero con su ticker exacto', () => {
    expect(mergeResults([btc], POPULAR_STOCKS, 'aapl')[0].symbol).toBe('US:AAPL');
  });
});
