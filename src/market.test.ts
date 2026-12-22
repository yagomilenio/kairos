import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchOlderCandles, OLDER_RETRY_MS } from './market';

describe('fetchOlderCandles', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('pide cada tramo una sola vez, también si viene vacío', async () => {
    const fetch = vi.fn(async () => new Response('[]'));
    vi.stubGlobal('fetch', fetch);
    await Promise.all([fetchOlderCandles('BTCUSDT', '1d', 1000), fetchOlderCandles('BTCUSDT', '1d', 1000)]);
    await fetchOlderCandles('BTCUSDT', '1d', 1000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('tras un fallo no reintenta hasta que pasa la espera', async () => {
    const fetch = vi.fn(async () => {
      throw new Error('sin red');
    });
    vi.stubGlobal('fetch', fetch);
    await expect(fetchOlderCandles('ETHUSDT', '1d', 1000)).rejects.toThrow();
    const calls = fetch.mock.calls.length;
    await expect(fetchOlderCandles('ETHUSDT', '1d', 1000)).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(calls);
    await vi.advanceTimersByTimeAsync(OLDER_RETRY_MS);
    await expect(fetchOlderCandles('ETHUSDT', '1d', 1000)).rejects.toThrow();
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
  });
});
