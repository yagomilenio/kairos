import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkKey, looksLikeKey } from './keyCheck';
import { widgetBridge } from './widgetBridge';

vi.mock('./widgetBridge', () => ({ widgetBridge: { checkEodhdKey: vi.fn() } }));

const respond = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('checkKey', () => {
  it('no consulta nada si lo pegado no parece una clave', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const raw of ['', '   ', 'abc', 'dos palabras largas', 'https://twelvedata.com/account'])
      expect(await checkKey('twelvedata', raw)).toBe('format');
    expect(fetch).not.toHaveBeenCalled();
    expect(looksLikeKey('abcd1234')).toBe(true);
  });

  it('Twelve Data: una sola consulta de uso, con la clave sin espacios alrededor', async () => {
    const fetch = respond(200, { current_usage: 1, plan_limit: 8 });
    vi.stubGlobal('fetch', fetch);
    expect(await checkKey('twelvedata', '  buena1234\n')).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('https://api.twelvedata.com/api_usage?apikey=buena1234');
  });

  it.each([
    [401, 'bad'],
    [429, 'limit'],
    [500, 'provider'],
  ])('Twelve Data: el error %i se traduce', async (code, result) => {
    vi.stubGlobal('fetch', respond(code, { status: 'error', code }));
    expect(await checkKey('twelvedata', 'clave1234')).toBe(result);
  });

  it('Twelve Data: sin red', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await checkKey('twelvedata', 'clave1234')).toBe('offline');
  });

  it('Alpha Vantage no se consulta: no hay forma de comprobarla', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await checkKey('alphavantage', 'CUALQUIERA123')).toBe('unverifiable');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [200, 'ok'],
    [401, 'bad'],
    [402, 'limit'],
    [0, 'offline'],
    [503, 'provider'],
  ])('EODHD: el estado %i llega del puente de Android', async (status, result) => {
    vi.mocked(widgetBridge.checkEodhdKey).mockResolvedValue({ status });
    expect(await checkKey('eodhd', 'clave1234')).toBe(result);
  });
});
