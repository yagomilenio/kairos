import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMarkets as fetchCoins } from './coingecko';
import { fetchMarkets } from './search';
import { searchStocks } from './twelvedata';
import { checkUpdate } from './update';

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android' },
  registerPlugin: () => ({ version: async () => ({ versionName: '1.0.0' }) }),
}));

/** Un servidor que nunca responde: solo termina si quien consulta aborta. */
const hung = ((_url: unknown, init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  })) as typeof fetch;

describe('consultas con plazo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hung);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each<[string, () => Promise<unknown>]>([
    ['mercados de CoinGecko', () => fetchCoins(['BTC'])],
    ['búsqueda de Twelve Data', () => searchStocks('apple')],
    ['mercados de Binance', () => fetchMarkets()],
    ['comprobación de actualizaciones', () => checkUpdate(hung)],
  ])('%s se abandona a los 20 s', async (_name, call) => {
    let outcome = 'pendiente';
    call().then(
      () => (outcome = 'resuelta'),
      (e: Error) => (outcome = e.name),
    );
    await vi.advanceTimersByTimeAsync(20_000);
    expect(outcome).toBe('TimeoutError');
  });
});
