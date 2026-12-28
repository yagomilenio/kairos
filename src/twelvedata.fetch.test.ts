import { afterEach, describe, expect, it, vi } from 'vitest';
import { STOCK_PREFIX } from './stockSymbol';
import { fetchStockCandles } from './twelvedata';

describe('fetchStockCandles ante un error del servidor', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [502, '<html>Bad Gateway</html>'],
    [500, JSON.stringify({ code: 500, status: 'error', message: 'Internal error' })],
  ])('un %i se identifica como Twelve Data %i', async (status, body) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
    await expect(fetchStockCandles(`${STOCK_PREFIX}AAPL`, '1h', 'clave')).rejects.toThrow(`Twelve Data ${status}`);
  });
});
