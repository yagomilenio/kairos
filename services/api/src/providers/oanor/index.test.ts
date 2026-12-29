import { describe, expect, it, vi } from 'vitest';
import { createOanor } from '.';
import type { OanorMarket } from './types';

const market: OanorMarket = {
  prefix: 'HK',
  exchange: 'HKEX',
  currency: 'HKD',
  quote: async (ticker, get) => (await get('hkex-api', 'v1/quote', { codes: ticker })) as { price: number; time: number },
};

const reply = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));

describe('oanor', () => {
  it('manda la clave en la cabecera y devuelve data', async () => {
    const fetch = reply({ success: true, data: { price: 1, time: 2 } });
    await expect(createOanor({ key: 'k', fetch }, [market]).quote('HK:00700')).resolves.toEqual({ price: 1, time: 2 });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://api.oanor.com/hkex-api/v1/quote?codes=00700');
    expect(init?.headers).toEqual({ 'x-oanor-key': 'k' });
  });

  it('sin clave no llama', async () => {
    const fetch = reply({});
    await expect(createOanor({ fetch }, [market]).quote('HK:00700')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rechaza respuestas sin éxito, mercados ajenos y datos que no ofrece', async () => {
    const oanor = createOanor({ key: 'k', fetch: reply({ success: false }) }, [market]);
    await expect(oanor.quote('HK:00700')).rejects.toMatchObject({ code: 'upstream_error' });
    await expect(oanor.quote('US:AAPL')).rejects.toMatchObject({ code: 'bad_request' });
    await expect(oanor.candles({ symbol: 'HK:00700', interval: '1d', limit: 5 })).rejects.toMatchObject({ code: 'plan_restricted' });
  });
});
