import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchTickers, parseTicker, rangePosition24h, spreadPct, tickersUrl } from './ticker';

const raw = (symbol: string, extra: Record<string, unknown> = {}) => ({
  symbol,
  lastPrice: '47082.01000000',
  priceChangePercent: '2.908',
  openPrice: '45751.41',
  highPrice: '47478.00',
  lowPrice: '45469.83',
  prevClosePrice: '45751.42',
  weightedAvgPrice: '46653.8',
  volume: '20208.09745',
  quoteVolume: '942784783.4',
  bidPrice: '47082.00',
  askPrice: '47082.01',
  count: 3570028,
  ...extra,
});

afterEach(() => vi.unstubAllGlobals());

describe('parseTicker', () => {
  it('convierte los campos numéricos', () => {
    const t = parseTicker(raw('BTCUSDT'))!;
    expect(t.symbol).toBe('BTCUSDT');
    expect(t.lastPrice).toBeCloseTo(47082.01, 6);
    expect(t.priceChangePercent).toBeCloseTo(2.908, 6);
    expect(t.trades).toBe(3570028);
  });
  it('un campo vacío o inválido queda en null, no en 0 ni NaN', () => {
    const t = parseTicker(raw('X', { bidPrice: '', askPrice: 'abc', volume: undefined }))!;
    expect(t.bidPrice).toBeNull();
    expect(t.askPrice).toBeNull();
    expect(t.volume).toBeNull();
  });
  it('rechaza entradas sin símbolo', () => {
    expect(parseTicker(null)).toBeNull();
    expect(parseTicker({ lastPrice: '1' })).toBeNull();
    expect(parseTicker({ symbol: '' })).toBeNull();
  });
});

describe('spreadPct / rangePosition24h', () => {
  it('spread sobre el punto medio', () => {
    expect(spreadPct(99, 101)).toBeCloseTo(2, 10);
  });
  it('spread null sin libro o cruzado', () => {
    expect(spreadPct(0, 0)).toBeNull();
    expect(spreadPct(null, 1)).toBeNull();
    expect(spreadPct(101, 99)).toBeNull();
  });
  it('posición en el rango de 24 h', () => {
    expect(rangePosition24h({ lastPrice: 15, highPrice: 20, lowPrice: 10 })).toBeCloseTo(50, 10);
    expect(rangePosition24h({ lastPrice: 10, highPrice: 10, lowPrice: 10 })).toBeNull();
  });
});

describe('fetchTickers', () => {
  const parseSymbols = (url: string) => JSON.parse(decodeURIComponent(new URL(url).searchParams.get('symbols') as string)) as string[];

  it('codifica la lista de símbolos como JSON en la URL', () => {
    expect(parseSymbols(tickersUrl(['BTCUSDT', 'ETHUSDT']))).toEqual(['BTCUSDT', 'ETHUSDT']);
  });

  it('parte en lotes de 100 y deduplica', async () => {
    const calls: string[][] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const list = parseSymbols(url);
      calls.push(list);
      return { ok: true, status: 200, json: async () => list.map((s) => raw(s)) };
    });
    const symbols = Array.from({ length: 150 }, (_, i) => `A${i}USDT`);
    const out = await fetchTickers([...symbols, 'a0usdt']);
    expect(calls.map((c) => c.length)).toEqual([100, 50]);
    expect(Object.keys(out)).toHaveLength(150);
  });

  it('si un símbolo no existe (400) lo aísla y devuelve el resto', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const list = parseSymbols(url);
      if (list.includes('BADUSDT')) return { ok: false, status: 400, text: async () => '{"code":-1121,"msg":"Invalid symbol."}', json: async () => ({}) };
      return { ok: true, status: 200, json: async () => list.map((s) => raw(s)) };
    });
    const out = await fetchTickers(['BTCUSDT', 'ETHUSDT', 'BADUSDT', 'SOLUSDT', 'BNBUSDT']);
    expect(Object.keys(out).sort()).toEqual(['BNBUSDT', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
  });

  it('un 400 que no es símbolo inválido se propaga en vez de vaciar el resultado', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 400, text: async () => '{"code":-1100,"msg":"Illegal characters"}', json: async () => ({}) }));
    await expect(fetchTickers(['BTCUSDT', 'ETHUSDT'])).rejects.toThrow(/400/);
  });

  it('una petición que no responde se corta a los 20 s', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }));
      const result = expect(fetchTickers(['BTCUSDT'])).rejects.toMatchObject({ name: 'TimeoutError' });
      await vi.advanceTimersByTimeAsync(20_000);
      await result;
    } finally {
      vi.useRealTimers();
    }
  });

  it('un error distinto de 400 se propaga', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 429, text: async () => 'rate limit', json: async () => ({}) }));
    await expect(fetchTickers(['BTCUSDT'])).rejects.toThrow(/429/);
  });
});
