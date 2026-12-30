import { describe, expect, it, vi } from 'vitest';
import { createProviderFetch } from './budget';
import { createRelay } from './relay';

const url = (key: string) => new URL(`http://x/relay/oanor/hkex-api/v1/quote?codes=700&apikey=${key}`);

describe('relé de oanor', () => {
  const setup = () => {
    const inner = vi.fn().mockImplementation(async () => Response.json({ success: true }));
    const oanor = { fetch: createProviderFetch({ perDay: 1, ttlMs: 60_000, fetch: inner }) };
    const other = { fetch: inner };
    return { inner, relay: createRelay({ binance: other, coingecko: other, twelvedata: other, alphavantage: other, eodhd: other, mansa: other, sahmk: other, sparcero: other, indianapi: other, jquants: other, nzxplorer: other, oanor }) };
  };

  it('manda la clave del usuario solo en la cabecera', async () => {
    const { inner, relay } = setup();
    await relay(url('secreta'));
    expect(inner.mock.calls[0][0]).toBe('https://api.oanor.com/hkex-api/v1/quote?codes=700');
    expect(inner.mock.calls[0][1].headers).toEqual({ 'x-oanor-key': 'secreta' });
  });

  it('no comparte caché ni cupo entre claves', async () => {
    const { inner, relay } = setup();
    expect((await relay(url('una'))).status).toBe(200);
    expect((await relay(url('otra'))).status).toBe(200);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('sin clave no llama a oanor', async () => {
    const { inner, relay } = setup();
    await expect(relay(url(''))).rejects.toMatchObject({ code: 'not_configured' });
    expect(inner).not.toHaveBeenCalled();
  });
});
