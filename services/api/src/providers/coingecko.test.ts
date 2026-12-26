import { describe, expect, it, vi } from 'vitest';
import { createCoinGecko } from './coingecko';

const reply = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));

describe('adaptador CoinGecko', () => {
  it('devuelve el precio en milisegundos', async () => {
    const fetch = reply({ bitcoin: { usd: 10, usd_24h_change: -2, last_updated_at: 100 } });

    await expect(createCoinGecko({ fetch }).quote('bitcoin')).resolves.toEqual({ price: 10, time: 100_000, currency: 'USD', changePercent: -2 });
  });

  it('distingue un id desconocido y no inventa velas', async () => {
    const api = createCoinGecko({ fetch: reply({}) });

    await expect(api.quote('nada')).rejects.toMatchObject({ code: 'not_found' });
    await expect(api.candles({ symbol: 'bitcoin', interval: '1d', limit: 1 })).rejects.toMatchObject({ code: 'bad_request' });
  });
});
