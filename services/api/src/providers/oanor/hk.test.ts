import { describe, expect, it, vi } from 'vitest';
import { createOanor } from '.';
import { HK } from './hk';

const tencent = {
  code: '00700',
  name: '腾讯控股',
  english_name: 'TENCENT',
  price: 348.2,
  previous_close: 351.8,
  open: 356,
  high: 356,
  low: 347.8,
  change_percent: -1.02,
  as_of: '2026/12/29 16:08:11',
};

const setup = (quotes: unknown[] = [tencent], status = 200) => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ success: status === 200, data: { quotes } }, { status }));
  return { fetch, oanor: createOanor({ key: 'k', fetch }, [HK]) };
};

describe('oanor Hong Kong', () => {
  it('rellena el código con ceros y convierte la hora de Hong Kong', async () => {
    const { fetch, oanor } = setup();
    await expect(oanor.quote('HK:700')).resolves.toEqual({
      price: 348.2,
      time: Date.UTC(2026, 11, 29, 8, 8, 11),
      currency: 'HKD',
      changePercent: -1.02,
      open: 356,
      high: 356,
      low: 347.8,
      previousClose: 351.8,
    });
    expect(fetch.mock.calls[0]![0]).toBe('https://api.oanor.com/hkex-api/v1/quote?codes=00700');
  });

  it('da not_found con un código inexistente', async () => {
    await expect(setup([], 404).oanor.quote('HK:99999')).rejects.toMatchObject({ code: 'not_found' });
    await expect(setup([]).oanor.quote('HK:99999')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('no llama con un código que no es numérico', async () => {
    const { fetch, oanor } = setup();
    await expect(oanor.quote('HK:TENCENT')).rejects.toMatchObject({ code: 'not_found' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('da no_data sin precio', async () => {
    await expect(setup([{ ...tencent, price: 0 }]).oanor.quote('HK:00700')).rejects.toMatchObject({ code: 'no_data' });
  });

  it('busca solo por código', async () => {
    const { fetch, oanor } = setup();
    await expect(oanor.search('tencent')).resolves.toEqual([]);
    await expect(oanor.search('70')).resolves.toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    await expect(oanor.search('700')).resolves.toEqual([
      { provider: 'oanor', symbol: 'HK:00700', name: 'TENCENT', exchange: 'HKEX', currency: 'HKD' },
    ]);
  });

  it('no falla al buscar un código inexistente, pero sí sin cupo', async () => {
    await expect(setup([], 404).oanor.search('99999')).resolves.toEqual([]);
    await expect(setup([], 429).oanor.search('700')).rejects.toMatchObject({ code: 'quota_exceeded' });
  });

  it('no ofrece velas', async () => {
    await expect(setup().oanor.candles({ symbol: 'HK:00700', interval: '1d', limit: 5 })).rejects.toMatchObject({ code: 'plan_restricted' });
  });
});
