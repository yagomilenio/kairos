import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchOlderCandles, OLDER_RETRY_MS, openCandleStream, STOCK_POLL_MS } from './market';
import { fetchStockCandles } from './twelvedata';

vi.mock('./twelvedata', async (original) => ({ ...(await original<typeof import('./twelvedata')>()), fetchStockCandles: vi.fn() }));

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

describe('sondeo de acciones', () => {
  const candle = { time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 };
  const fetch = vi.mocked(fetchStockCandles);
  const open = () => openCandleStream('US:AAPL', '1d', { onEvent: () => {} });

  beforeEach(() => {
    vi.useFakeTimers();
    fetch.mockReset().mockResolvedValue([candle]);
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k.includes('alphavantage') ? null : 'clave') });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('con la bolsa cerrada consulta una sola vez', async () => {
    vi.setSystemTime(new Date('2026-12-19T15:00:00Z')); // sábado
    const stream = open();
    await vi.advanceTimersByTimeAsync(10 * STOCK_POLL_MS);
    expect(fetch).toHaveBeenCalledTimes(1);
    stream.close();
  });

  it('con la bolsa cerrada reintenta mientras la consulta falle', async () => {
    vi.setSystemTime(new Date('2026-12-19T15:00:00Z'));
    fetch.mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce([]);
    const stream = open();
    await vi.advanceTimersByTimeAsync(10 * STOCK_POLL_MS);
    expect(fetch).toHaveBeenCalledTimes(3);
    stream.close();
  });

  it('hace una consulta más al cerrar y después para', async () => {
    vi.setSystemTime(new Date('2026-12-18T20:58:30Z')); // viernes, 15:58:30 en Nueva York
    const stream = open();
    await vi.advanceTimersByTimeAsync(20 * STOCK_POLL_MS);
    // 15:59, 16:00, 16:01 y la del cierre
    expect(fetch).toHaveBeenCalledTimes(4);
    stream.close();
  });
});
