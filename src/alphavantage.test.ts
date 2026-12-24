import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALPHA_KEY_STORAGE, fetchAlphaCandles, parseAlphaSeries, usesAlpha } from './alphavantage';

const body = {
  'Time Series (Daily)': {
    '2026-12-23': { '1. open': '2', '2. high': '3', '3. low': '1', '4. close': '2.5', '5. volume': '10' },
    '2026-12-22': { '1. open': '1', '2. high': '2', '3. low': '1', '4. close': '2', '5. volume': '5' },
  },
};

describe('alphavantage', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ordena de la más antigua a la más nueva', () => {
    expect(parseAlphaSeries(body).map((c) => c.close)).toEqual([2, 2.5]);
  });

  it('muestra el aviso de cupo', () => {
    expect(() => parseAlphaSeries({ Information: '25 requests per day' })).toThrow('25 requests per day');
  });

  it('solo se usa en Toronto y con clave guardada', () => {
    expect(usesAlpha('CA:FFH')).toBe(false);
    store.set(ALPHA_KEY_STORAGE, 'k');
    expect(usesAlpha('CA:FFH')).toBe(true);
    expect(usesAlpha('US:AAPL')).toBe(false);
  });

  it('no enseña la clave que repite el aviso de cupo', async () => {
    store.set(ALPHA_KEY_STORAGE, 'SECRETA123');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ Information: 'API key SECRETA123: 25 requests per day' }))));
    await expect(fetchAlphaCandles('CA:RY', '1d')).rejects.toThrow('API key ***: 25 requests per day');
  });

  it('pide una vez y luego tira de la caché', async () => {
    store.set(ALPHA_KEY_STORAGE, 'k');
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(body)));
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([fetchAlphaCandles('CA:FFH', '1d'), fetchAlphaCandles('CA:FFH', '1d')]);
    expect((await fetchAlphaCandles('CA:FFH', '1d', 1))[0].close).toBe(2.5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('symbol=FFH.TRT');
  });
});

describe('fallos de Alpha Vantage', () => {
  it('un fallo de red no bloquea el siguiente intento', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchAlphaCandles('CA:SINRED', '1d')).rejects.toThrow('Failed to fetch');
    await expect(fetchAlphaCandles('CA:SINRED', '1d')).rejects.toThrow('Failed to fetch');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rechaza una serie vacía', () => {
    expect(() => parseAlphaSeries({ 'Time Series (Daily)': {} })).toThrow('no tiene datos');
  });
});
