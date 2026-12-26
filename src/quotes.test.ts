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

  it('vuelve a consultar si se pide un dato más reciente que la caché', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ close: '10', percent_change: '1' })));
    vi.stubGlobal('fetch', fetcher);
    const { signal } = new AbortController();
    await fetchStockQuote('US:MSFT', 'k', signal);
    vi.advanceTimersByTime(61_000);
    await fetchStockQuote('US:MSFT', 'k', signal, 60_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('pide la cotización de FFH a Toronto', async () => {
    const fetcher = vi.fn(async (_url: string) => new Response(JSON.stringify({ close: '2951', percent_change: '1' })));
    vi.stubGlobal('fetch', fetcher);
    const { signal } = new AbortController();
    await fetchStockQuote('CA:FFH', 'k', signal);
    const url = new URL(fetcher.mock.calls[0][0]);
    expect(url.searchParams.get('symbol')).toBe('FFH');
    expect(url.searchParams.get('country')).toBe('Canada');
    expect(url.searchParams.get('exchange')).toBe('TSX');
  });
});

describe('fetchStockQuote con un 5xx', () => {
  it('da un error legible aunque el cuerpo sea HTML', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Bad Gateway</html>', { status: 502 })));
    await expect(fetchStockQuote('US:NVDA', 'k5xx', new AbortController().signal)).rejects.toThrow('Twelve Data 502');
  });
});
