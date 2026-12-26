import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { ServiceError, type Adapter } from './providers/common';

const fake = (id: Adapter['id'], over: Partial<Adapter> = {}): Adapter => ({
  id,
  search: vi.fn(async () => [{ provider: id, symbol: 'X', name: 'X' }]),
  quote: vi.fn(async () => ({ price: 1, time: 2 })),
  candles: vi.fn(async () => []),
  ...over,
});
const get = (app: ReturnType<typeof createApp>, path: string) => app(new Request(`http://api${path}`));

describe('rutas de datos', () => {
  it('pasa la petición de velas al adaptador con los valores por defecto', async () => {
    const binance = fake('binance');

    const res = await get(createApp([binance]), '/v1/candles?provider=binance&symbol=BTCUSDT&interval=1d');

    expect(res.status).toBe(200);
    expect(binance.candles).toHaveBeenCalledWith({ symbol: 'BTCUSDT', interval: '1d', limit: 300, before: undefined });
  });

  it.each([
    '/v1/candles?provider=binance&symbol=BTCUSDT&interval=3d',
    '/v1/candles?provider=binance&symbol=BTCUSDT&interval=1d&limit=1001',
    '/v1/candles?provider=binance&symbol=BTCUSDT&interval=1d&before=',
    '/v1/quote?provider=otro&symbol=BTCUSDT',
    '/v1/search?q=',
  ])('rechaza %s', async (path) => {
    expect((await get(createApp([fake('binance')]), path)).status).toBe(400);
  });

  it('busca aunque un proveedor falle y sin gastar los cupos pequeños', async () => {
    const down = fake('twelvedata', { search: async () => Promise.reject(new ServiceError('not_configured', 'sin clave')) });
    const alpha = fake('alphavantage');
    const eodhd = fake('eodhd');

    const res = await get(createApp([down, fake('binance'), alpha, eodhd]), '/v1/search?q=x');

    expect(await res.json()).toEqual([{ provider: 'binance', symbol: 'X', name: 'X' }]);
    expect(alpha.search).not.toHaveBeenCalled();
    expect(eodhd.search).not.toHaveBeenCalled();
  });

  it('no devuelve el texto de un error inesperado', async () => {
    const broken = fake('binance', { quote: async () => Promise.reject(new Error('https://x?apikey=secreta')) });

    const res = await get(createApp([broken]), '/v1/quote?provider=binance&symbol=BTCUSDT');

    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('secreta');
  });
});
