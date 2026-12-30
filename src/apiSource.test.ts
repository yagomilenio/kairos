import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiCandles, apiQuote, usesApi } from './apiSource';
import { PermanentError } from './twelvedata';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const stub = (...responses: Response[]) => {
  vi.stubEnv('VITE_API_URL', 'https://api.example');
  const fetch = vi.fn(async (_url: string) => responses.shift()!);
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('acciones por la API', () => {
  it('solo se usa con URL configurada y para acciones', () => {
    vi.stubEnv('VITE_API_URL', '');
    expect(usesApi('US:AAPL')).toBe(false);
    vi.stubEnv('VITE_API_URL', 'https://api.example');
    expect(usesApi('US:AAPL')).toBe(true);
    expect(usesApi('BTCUSDT')).toBe(false);
  });

  it('pide EE. UU. a Twelve Data', async () => {
    const fetch = stub(json([]));
    await apiCandles('US:AAPL', '1d', 5000);
    expect(fetch.mock.calls[0]![0]).toBe('https://api.example/v1/candles?provider=twelvedata&symbol=US%3AAAPL&interval=1d&limit=1000');
  });

  it('en Toronto pasa a Alpha Vantage si EODHD falla', async () => {
    const fetch = stub(json({ code: 'quota_exceeded', message: 'Sin cuota' }, 429), json({ price: 2, time: 3 }));
    await expect(apiQuote('CA:FFH')).resolves.toEqual({ price: 2, time: 3, provider: 'alphavantage' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('marca como permanente lo que no mejora repitiendo', async () => {
    stub(json({ code: 'not_configured', message: 'Sin clave' }, 503));
    await expect(apiQuote('US:AAPL')).rejects.toBeInstanceOf(PermanentError);
  });
});

describe('mercados de oanor sin velas', () => {
  it('con clave de oanor no van a la API', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test');
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'kairos:oanor:key' ? 'clave' : null) });
    expect(usesApi('HK:700')).toBe(false);
    expect(usesApi('NZ:FPH')).toBe(false);
  });
});
