import { describe, expect, it, vi } from 'vitest';
import { createOanor } from '.';
import { NZ } from './nz';

const reply = (data: unknown, status = 200) => vi.fn<typeof fetch>(async () => Response.json({ success: true, data }, { status }));
const oanor = (fetch: typeof globalThis.fetch) => createOanor({ key: 'k', fetch }, [NZ]);
const row = {
  symbol: 'FPH',
  name: 'Fisher & Paykel Healthcare Corporation Limited',
  last: 49.34,
  change_pct: -0.7243,
  open: 49.79,
  high: 49.79,
  low: 49.31,
  market_time: '2026-12-29T04:00:00.000Z',
};

describe('oanor Nueva Zelanda', () => {
  it('pide la cotización por ticker y la traduce', async () => {
    const fetch = reply({ quotes: [row] });
    await expect(oanor(fetch).quote('NZ:FPH')).resolves.toEqual({
      price: 49.34,
      time: Date.UTC(2026, 11, 29, 4),
      currency: 'NZD',
      changePercent: -0.7243,
      open: 49.79,
      high: 49.79,
      low: 49.31,
    });
    expect(fetch.mock.calls[0]![0]).toBe('https://api.oanor.com/newzealand-stock-api/v1/quote?symbols=FPH');
  });

  it('un símbolo inexistente es not_found', async () => {
    const fetch = reply({ quotes: [{ symbol: 'ZZZZQ', ticker: 'NZX:ZZZZQ', found: false }] });
    await expect(oanor(fetch).quote('NZ:ZZZZQ')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('sin precio o sin hora es no_data', async () => {
    for (const broken of [{ ...row, last: null }, { ...row, market_time: undefined }]) {
      await expect(oanor(reply({ quotes: [broken] })).quote('NZ:FPH')).rejects.toMatchObject({ code: 'no_data' });
    }
  });

  it('una respuesta sin lista es upstream_error', async () => {
    await expect(oanor(reply({})).quote('NZ:FPH')).rejects.toMatchObject({ code: 'upstream_error' });
    await expect(oanor(reply({})).search('fph')).rejects.toMatchObject({ code: 'upstream_error' });
  });

  it('sin cupo es quota_exceeded', async () => {
    for (const status of [402, 429]) {
      await expect(oanor(reply({}, status)).quote('NZ:FPH')).rejects.toMatchObject({ code: 'quota_exceeded' });
    }
  });

  it('busca por ticker o nombre en la clasificación', async () => {
    const fetch = reply({ results: [row, { symbol: 'AIA', name: 'Auckland International Airport Limited' }] });
    await expect(oanor(fetch).search('paykel')).resolves.toEqual([
      { provider: 'oanor', symbol: 'NZ:FPH', name: row.name, exchange: 'NZX', currency: 'NZD' },
    ]);
    await expect(oanor(fetch).search('aia')).resolves.toMatchObject([{ symbol: 'NZ:AIA' }]);
    expect(fetch.mock.calls[0]![0]).toBe('https://api.oanor.com/newzealand-stock-api/v1/screener?sort=market_cap&order=desc&limit=100');
  });

  it('no ofrece velas y no gasta llamadas', async () => {
    const fetch = reply({});
    await expect(oanor(fetch).candles({ symbol: 'NZ:FPH', interval: '1d', limit: 5 })).rejects.toMatchObject({ code: 'plan_restricted' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
