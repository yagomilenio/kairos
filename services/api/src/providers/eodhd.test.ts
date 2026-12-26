import { describe, expect, it, vi } from 'vitest';
import { createEodhd, XETRA } from './eodhd';

const reply = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => Response.json(body, { status }));
const day = (date: string, close: number) => ({ date, open: 1, high: 2, low: 0.5, close, volume: 10 });

describe('adaptador EODHD', () => {
  it('pide Toronto con .TO y devuelve milisegundos', async () => {
    const fetch = reply({ close: 100.5, timestamp: 1_800_000_000, change_p: -1 });
    const quote = await createEodhd({ key: 'k', fetch }).quote('CA:FFH');
    expect(String(fetch.mock.calls[0]![0])).toContain('/real-time/FFH.TO?');
    expect(quote).toEqual({ price: 100.5, time: 1_800_000_000_000, currency: 'CAD', changePercent: -1 });
  });

  it('rechaza el intradía sin llamar al proveedor', async () => {
    const fetch = reply([]);
    await expect(createEodhd({ key: 'k', fetch }).candles({ symbol: 'CA:FFH', interval: '1h', limit: 10 })).rejects.toMatchObject({
      code: 'plan_restricted',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('recorta al límite y excluye lo que no es anterior a before', async () => {
    const fetch = reply([day('2026-12-21', 1), day('2026-12-22', 2), day('2026-12-23', 3)]);
    const candles = await createEodhd({ key: 'k', fetch }).candles({
      symbol: 'CA:FFH',
      interval: '1d',
      limit: 1,
      before: Date.UTC(2026, 11, 23),
    });
    expect(candles.map((c) => c.close)).toEqual([2]);
  });

  it('un 403 no se reintenta ni filtra la clave', async () => {
    const fetch = reply({}, 403);
    const error = await createEodhd({ key: 'clave-secreta', fetch }).quote('CA:FFH').catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'plan_restricted', status: 403 });
    expect((error as Error).message).not.toContain('clave-secreta');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('avisa si falta la clave o no hay precio', async () => {
    await expect(createEodhd({}).quote('CA:FFH')).rejects.toMatchObject({ code: 'not_configured' });
    await expect(createEodhd({ key: 'k', fetch: reply({ close: 'NA', timestamp: 'NA' }) }).quote('CA:FFH')).rejects.toMatchObject({
      code: 'no_data',
    });
  });

  it('construye 1y desde las mensuales', async () => {
    const fetch = reply([day('2025-11-01', 1), day('2025-12-01', 2), day('2026-01-01', 3)]);
    const candles = await createEodhd({ key: 'k', fetch }).candles({ symbol: 'CA:FFH', interval: '1y', limit: 10 });
    expect(candles.map((c) => c.close)).toEqual([2, 3]);
    expect(String(fetch.mock.calls[0]![0])).toContain('period=m');
  });

  it('Xetra (aparcado, simulado) pide .XETRA en euros y no acepta otros prefijos', async () => {
    const fetch = reply({ close: 10, timestamp: 1_800_000_000 });
    const xetra = createEodhd({ key: 'k', fetch }, XETRA);
    await expect(xetra.quote('DE:SAP')).resolves.toMatchObject({ price: 10, currency: 'EUR' });
    expect(String(fetch.mock.calls[0]![0])).toContain('/real-time/SAP.XETRA?');
    await expect(xetra.quote('CA:FFH')).rejects.toMatchObject({ code: 'bad_request' });
  });
});
