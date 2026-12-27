import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../packages/contract/src/client';
import { TransientError } from './alphavantage';
import type { StreamOptions } from './binance';
import { GAP_RETRY_MS, NO_DATA, openCandleFeed } from './candleFeed';
import { fetchCandles, fetchOlderCandles } from './market';
import { RateLimitError } from './rateLimit';

let stream: StreamOptions;
const close = vi.fn();

vi.mock('./market', () => ({
  fetchCandles: vi.fn(),
  fetchOlderCandles: vi.fn(),
  openCandleStream: vi.fn((_s: string, _i: string, opts: StreamOptions) => {
    stream = opts;
    return { close };
  }),
}));

const candle = (time: number) => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 });
const handlers = () => ({ onHistory: vi.fn(), onUpdate: vi.fn(), onError: vi.fn(), onStatus: vi.fn() });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('openCandleFeed', () => {
  beforeEach(() => {
    vi.mocked(fetchCandles).mockReset().mockResolvedValue([candle(60)]);
    vi.mocked(fetchOlderCandles).mockReset().mockResolvedValue([candle(0)]);
    close.mockClear();
  });

  it('tras un corte pide las velas perdidas y las entrega como nuevas', async () => {
    const h = handlers();
    openCandleFeed('BTCUSDT', '1m', h);
    await flush();
    vi.mocked(fetchCandles).mockResolvedValue([candle(120)]);
    stream.onReconnect?.();
    await flush();
    expect(fetchCandles).toHaveBeenCalledTimes(2);
    expect(h.onUpdate).toHaveBeenCalledWith([candle(120)]);
  });

  it('borra el error de la carga inicial al recuperar las velas tras reconectar', async () => {
    vi.mocked(fetchCandles).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue([candle(120)]);
    const h = handlers();
    openCandleFeed('BTCUSDT', '1m', h);
    await flush();
    expect(h.onError).toHaveBeenLastCalledWith('Sin conexión con la fuente de datos');
    stream.onReconnect?.();
    await flush();
    expect(h.onError).toHaveBeenLastCalledWith(null);
  });

  it('cerrado (otro símbolo o clave) ignora las respuestas pendientes', async () => {
    const h = handlers();
    const feed = openCandleFeed('BTCUSDT', '1m', h);
    feed.loadOlder(60);
    stream.onReconnect?.();
    feed.close();
    await flush();
    expect(close).toHaveBeenCalled();
    expect(h.onHistory).not.toHaveBeenCalled();
    expect(h.onUpdate).not.toHaveBeenCalled();
  });

  it('muestra el error inicial y lo borra cuando el sondeo vuelve a funcionar', async () => {
    vi.mocked(fetchCandles).mockRejectedValue(new Error('fallo'));
    const h = handlers();
    openCandleFeed('AAPL', '1d', h);
    await flush();
    expect(h.onError).toHaveBeenLastCalledWith('fallo');
    stream.onStatus?.('polling' as never);
    expect(h.onError).toHaveBeenLastCalledWith(null);
  });

  it('reintenta pronto la carga inicial si el backend responde 503', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(fetchCandles).mockRejectedValueOnce(new ApiError(503, 'upstream_error', 'HTTP 503'));
      openCandleFeed('AAPL', '1d', handlers());
      await vi.advanceTimersByTimeAsync(GAP_RETRY_MS);
      expect(fetchCandles).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('avisa si no llega ninguna vela', async () => {
    vi.mocked(fetchCandles).mockResolvedValue([]);
    const h = handlers();
    openCandleFeed('AAPL', '1d', h);
    await flush();
    expect(h.onError).toHaveBeenLastCalledWith(NO_DATA);
  });

  it('traduce los errores de red y de formato', async () => {
    for (const [error, text] of [
      [new TypeError('Failed to fetch'), 'Sin conexión con la fuente de datos'],
      [new SyntaxError('Unexpected token'), 'La fuente de datos ha respondido con un error'],
    ] as const) {
      vi.mocked(fetchCandles).mockRejectedValue(error);
      const h = handlers();
      openCandleFeed('AAPL', '1d', h);
      await flush();
      expect(h.onError).toHaveBeenLastCalledWith(text);
    }
  });

  it('no muestra el límite de consultas como error', async () => {
    vi.mocked(fetchCandles).mockRejectedValue(Object.create(RateLimitError.prototype));
    const h = handlers();
    openCandleFeed('AAPL', '1d', h);
    await flush();
    expect(h.onError).not.toHaveBeenCalled();
  });

  it('no pide dos tramos antiguos a la vez', async () => {
    const feed = openCandleFeed('BTCUSDT', '1m', handlers());
    feed.loadOlder(60);
    feed.loadOlder(60);
    expect(fetchOlderCandles).toHaveBeenCalledTimes(1);
    await flush();
    feed.loadOlder(0);
    expect(fetchOlderCandles).toHaveBeenCalledTimes(2);
  });

  it('si el relleno falla, reintenta desde el corte aunque el directo haya avanzado', async () => {
    vi.useFakeTimers();
    const h = handlers();
    const feed = openCandleFeed('BTCUSDT', '1m', h);
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(fetchCandles).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue([candle(60), candle(120)]);
    stream.onReconnect?.();
    stream.onEvent({ candle: candle(600_000), closed: false });
    await vi.advanceTimersByTimeAsync(GAP_RETRY_MS);
    expect(h.onUpdate).toHaveBeenLastCalledWith([candle(60), candle(120)]);
    feed.close();
    vi.useRealTimers();
  });

  it('no reintenta el relleno con un error permanente y lo muestra', async () => {
    vi.useFakeTimers();
    try {
      const h = handlers();
      const feed = openCandleFeed('BTCUSDT', '1m', h);
      await vi.advanceTimersByTimeAsync(0);
      vi.mocked(fetchCandles).mockRejectedValue(new Error('clave no válida'));
      stream.onReconnect?.();
      await vi.advanceTimersByTimeAsync(GAP_RETRY_MS * 4);
      expect(fetchCandles).toHaveBeenCalledTimes(2);
      expect(h.onError).toHaveBeenLastCalledWith('clave no válida');
      feed.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('avisa si falla el tramo antiguo y borra el aviso cuando carga', async () => {
    vi.mocked(fetchOlderCandles).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const h = handlers();
    const feed = openCandleFeed('BTCUSDT', '1m', h);
    await flush();
    feed.loadOlder(60);
    await flush();
    expect(h.onError).toHaveBeenLastCalledWith('Sin conexión con la fuente de datos');
    feed.loadOlder(60);
    await flush();
    expect(h.onError).toHaveBeenLastCalledWith(null);
  });

  it('reintenta la carga inicial tras un fallo pasajero y borra el error', async () => {
    vi.useFakeTimers();
    for (const error of [new TypeError('Failed to fetch'), new Error('Binance 503'), new Error('Twelve Data 502'), new Error('Alpha Vantage 500'), new TransientError('ráfaga'), Object.assign(new Error('tarde'), { name: 'TimeoutError' })]) {
      vi.mocked(fetchCandles).mockReset().mockRejectedValueOnce(error).mockResolvedValue([candle(60)]);
      const h = handlers();
      const feed = openCandleFeed('BTCUSDT', '1m', h);
      await vi.advanceTimersByTimeAsync(GAP_RETRY_MS);
      expect(h.onHistory).toHaveBeenCalledWith([candle(60)]);
      expect(h.onError).toHaveBeenLastCalledWith(null);
      feed.close();
    }
    vi.useRealTimers();
  });

  it('reintenta la carga inicial si Binance responde 429', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(fetchCandles).mockReset().mockRejectedValueOnce(new Error('Binance 429: Too many requests')).mockResolvedValue([candle(60)]);
      const h = handlers();
      const feed = openCandleFeed('BTCUSDT', '1m', h);
      await vi.advanceTimersByTimeAsync(GAP_RETRY_MS);
      expect(h.onHistory).toHaveBeenCalledWith([candle(60)]);
      expect(h.onError).toHaveBeenLastCalledWith(null);
      feed.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('no reintenta la carga inicial con un error permanente ni tras cerrar', async () => {
    vi.useFakeTimers();
    vi.mocked(fetchCandles).mockRejectedValue(new Error('clave no válida'));
    const bad = openCandleFeed('AAPL', '1d', handlers());
    await vi.advanceTimersByTimeAsync(GAP_RETRY_MS * 4);
    expect(fetchCandles).toHaveBeenCalledTimes(1);
    bad.close();

    vi.mocked(fetchCandles).mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    const closed = openCandleFeed('BTCUSDT', '1m', handlers());
    await vi.advanceTimersByTimeAsync(0);
    closed.close();
    await vi.advanceTimersByTimeAsync(GAP_RETRY_MS * 4);
    expect(fetchCandles).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('pagina hacia atrás si el corte no cabe en una consulta', async () => {
    const h = handlers();
    openCandleFeed('BTCUSDT', '1m', h);
    await flush();
    vi.mocked(fetchCandles).mockResolvedValue([candle(180)]);
    vi.mocked(fetchOlderCandles).mockResolvedValue([candle(60), candle(120)]);
    stream.onReconnect?.();
    await flush();
    expect(h.onUpdate).toHaveBeenLastCalledWith([candle(60), candle(120), candle(180)]);
  });
});
