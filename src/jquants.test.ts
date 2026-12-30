import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchJQuantsCandles, JQUANTS_KEY_STORAGE, parseJQuantsBars, usesJQuants } from './jquants';

const bar = (Date: string, close: number | null) => ({ Date, AdjO: close, AdjH: close, AdjL: close, AdjC: close, AdjVo: 10 });
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('J-Quants', () => {
  it('solo se usa en Japón y con la clave del usuario', () => {
    expect(usesJQuants('JP:7203')).toBe(false);
    store.set(JQUANTS_KEY_STORAGE, 'propia');
    expect(usesJQuants('JP:7203')).toBe(true);
    expect(usesJQuants('US:AAPL')).toBe(false);
  });

  it('omite los días sin negociación y ordena por fecha', () => {
    const rows = parseJQuantsBars([bar('2026-01-06', 2), bar('2026-01-07', null), bar('2026-01-05', 1)]);
    expect(rows.map((r) => r.close)).toEqual([1, 2]);
  });

  it('sigue las páginas y agrupa las semanas sin pedir de nuevo', async () => {
    store.set(JQUANTS_KEY_STORAGE, 'propia');
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [bar('2026-01-05', 1)], pagination_key: 'p2' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [bar('2026-01-06', 3)] })));
    vi.stubGlobal('fetch', fetch);
    expect(await fetchJQuantsCandles('JP:1111', '1d')).toHaveLength(2);
    const week = await fetchJQuantsCandles('JP:1111', '1w');
    expect(week).toMatchObject([{ open: 1, high: 3, low: 1, close: 3, volume: 20 }]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(fetch.mock.calls[1][0])).toContain('pagination_key=p2');
  });

  it('tras un 429 no insiste', async () => {
    store.set(JQUANTS_KEY_STORAGE, 'propia');
    const fetch = vi.fn(async () => new Response('{}', { status: 429 }));
    vi.stubGlobal('fetch', fetch);
    await expect(fetchJQuantsCandles('JP:2222', '1d')).rejects.toThrow('5');
    await expect(fetchJQuantsCandles('JP:2222', '1d')).rejects.toThrow('5');
    expect(fetch).toHaveBeenCalledOnce();
  });
});
