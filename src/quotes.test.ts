import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStockQuote, parseQuote } from './quotes';

afterEach(() => vi.unstubAllGlobals());

describe('parseQuote', () => {
  it('lee precio y variación', () => {
    expect(parseQuote({ close: '190.5', percent_change: '-1.25' })).toEqual({ price: 190.5, changePct: -1.25 });
  });

  it('rechaza errores y respuestas incompletas', () => {
    expect(() => parseQuote({ status: 'error', code: 401 })).toThrow('no válida');
    expect(() => parseQuote({})).toThrow();
  });
});

describe('fetchStockQuote', () => {
  it('no repite la consulta mientras la caché es válida', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ close: '10', percent_change: '1' })));
    vi.stubGlobal('fetch', fetcher);
    const { signal } = new AbortController();
    await fetchStockQuote('US:AAPL', 'k', signal);
    await fetchStockQuote('US:AAPL', 'k', signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
