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

describe('fetchStockQuote por la API', () => {
  afterEach(() => vi.useRealTimers());

  const answer = (time: number) => vi.fn(async (_url: string) => new Response(JSON.stringify({ price: 10, changePercent: 1, time, currency: 'CAD' })));
  const ask = (symbol: string) => fetchStockQuote(symbol, '', new AbortController().signal);

  it('pide la cotización a la API, no al proveedor', async () => {
    const fetcher = answer(Date.now());
    vi.stubGlobal('fetch', fetcher);
    expect(await ask('US:AAPL')).toEqual({ price: 10, changePct: 1 });
    expect(fetcher.mock.calls[0]![0]).toBe('https://api.test/v1/quote?provider=twelvedata&symbol=US%3AAAPL');
  });

  it.each([
    ['2026-12-23T20:00:00Z', undefined],
    ['2026-12-22T20:00:00Z', true],
  ])('Toronto con precio de %s: antiguo = %s', async (time, stale) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T23:00:00Z'));
    vi.stubGlobal('fetch', answer(Date.parse(time)));
    const q = await ask('CA:FFH');
    expect([q.source, q.stale, q.pending]).toEqual(['eodhd', stale, stale]);
  });

  it('da un error legible aunque el cuerpo sea HTML', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Bad Gateway</html>', { status: 502 })));
    await expect(ask('US:NVDA')).rejects.toThrow('502');
  });
});
