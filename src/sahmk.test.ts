import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const body = { price: 25.5, change_percent: -0.4, updated_at: '2026-12-29T12:00:00Z' };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

describe('sahmk', () => {
  beforeEach(() => {
    vi.resetModules();
    const store = new Map([['kairos:sahmk:key', 'clave']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lee el precio y rechaza respuestas incompletas', async () => {
    const { parseSahmkQuote } = await import('./sahmk');
    expect(parseSahmkQuote(body)).toEqual({ price: 25.5, changePct: -0.4, time: Date.parse(body.updated_at) });
    expect(() => parseSahmkQuote({ price: 0 })).toThrow('SAHMK');
  });

  it('solo atiende valores saudíes cuando hay clave', async () => {
    const { usesSahmk } = await import('./sahmk');
    expect(usesSahmk('SA:2222')).toBe(true);
    expect(usesSahmk('US:AAPL')).toBe(false);
  });

  it('manda la clave en X-Api-Key y no en la URL', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => reply(body));
    vi.stubGlobal('fetch', fetch);
    const { fetchSahmkQuote } = await import('./sahmk');
    await fetchSahmkQuote('SA:2222');
    expect(String(fetch.mock.calls[0][0])).not.toContain('clave');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ 'X-Api-Key': 'clave' });
  });

  it('no gasta otra petición mientras el precio está en caché', async () => {
    const fetch = vi.fn(async () => reply(body));
    vi.stubGlobal('fetch', fetch);
    const { fetchSahmkQuote } = await import('./sahmk');
    await Promise.all([fetchSahmkQuote('SA:2222'), fetchSahmkQuote('SA:2222')]);
    await fetchSahmkQuote('SA:2222');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('no reintenta enseguida tras agotar el cupo', async () => {
    const fetch = vi.fn(async () => reply({}, 429));
    vi.stubGlobal('fetch', fetch);
    const { fetchSahmkQuote } = await import('./sahmk');
    await expect(fetchSahmkQuote('SA:2222')).rejects.toThrow('SAHMK');
    await expect(fetchSahmkQuote('SA:2222')).rejects.toThrow('SAHMK');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('filtra el directorio en el dispositivo y descarta los sukuk', async () => {
    const fetch = vi.fn(async () =>
      reply({
        total: 2,
        results: [
          { symbol: '2222', name_en: 'Saudi Aramco' },
          { symbol: '5001', name_en: 'Aramco Sukuk', security_type: 'Sukuk' },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetch);
    const { searchSahmk } = await import('./sahmk');
    expect((await searchSahmk('aramco')).map((c) => c.ticker)).toEqual(['2222']);
    await searchSahmk('2222');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
