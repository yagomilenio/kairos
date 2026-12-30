import { afterEach, describe, expect, it, vi } from 'vitest';
import { usesApi } from './apiSource';
import { intervalsFor } from './market';
import { OANOR_KEY_STORAGE, oanorQuote, typedOanor, usesOanor } from './oanor';
import { PermanentError } from './twelvedata';

const withKey = (key = 'mi-clave') => vi.stubGlobal('localStorage', { getItem: (name: string) => (name === OANOR_KEY_STORAGE ? key : null) });

describe('oanor con la clave del usuario', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('sin clave no cambia nada', () => {
    withKey('');
    expect(usesOanor('AE:EMAAR')).toBe(false);
    expect(typedOanor('AE:EMAAR')).toEqual([]);
  });

  it('solo pone las velas de Emiratos y Sudáfrica', () => {
    withKey();
    vi.stubEnv('VITE_API_URL', 'https://api.example');
    expect(intervalsFor('ZA:NPN')).not.toContain('1m');
    expect(usesApi('ZA:NPN')).toBe(false);
    expect(usesApi('HK:700')).toBe(false);
  });

  it('ofrece el símbolo escrito entero', () => {
    withKey();
    expect(typedOanor(' ae:emaar ')).toEqual([{ symbol: 'AE:EMAAR', ticker: 'EMAAR', name: 'EMAAR' }]);
  });

  it('pide por el relé con la clave del usuario', async () => {
    withKey();
    vi.stubEnv('VITE_API_URL', 'https://api.example');
    const fetch = vi.fn().mockResolvedValue(Response.json({ success: true, data: { quotes: [{ symbol: 'AIR', last: 10, change_pct: 2, market_time: '2026-12-29T04:00:00Z' }] } }));
    vi.stubGlobal('fetch', fetch);
    expect(await oanorQuote('NZ:AIR')).toEqual({ price: 10, changePct: 2 });
    expect(fetch.mock.calls[0][0]).toBe('https://api.example/relay/oanor/newzealand-stock-api/v1/quote?symbols=AIR&apikey=mi-clave');
  });

  it('una clave rechazada no se reintenta', async () => {
    withKey();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
    await expect(oanorQuote('NZ:AIR')).rejects.toBeInstanceOf(PermanentError);
  });
});
