import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({ alphaDaily: vi.fn() }));
vi.mock('./widgetBridge', () => ({ widgetBridge: bridge }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' } }));

import { ALPHA_KEY_STORAGE, TransientError, alphaStale, fetchAlphaCandles } from './alphavantage';

const day = (close: string) => ({ '1. open': '1', '2. high': '3', '3. low': '1', '4. close': close, '5. volume': '5' });
const body = JSON.stringify({ 'Time Series (Daily)': { '2026-12-23': day('2.5'), '2026-12-22': day('2') } });

describe('Alpha Vantage en Android', () => {
  const store = new Map<string, string>([[ALPHA_KEY_STORAGE, 'k']]);
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('pide la diaria a la caché nativa y conserva su hora de descarga', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    bridge.alphaDaily.mockResolvedValue({ body, at: Date.now() - 7 * 3_600_000 });
    const rows = await fetchAlphaCandles('CA:FFH', '1d');
    expect(rows.map((c) => c.close)).toEqual([2, 2.5]);
    expect(bridge.alphaDaily).toHaveBeenCalledWith({ ticker: 'FFH' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(alphaStale('CA:FFH', '1d')).toBe(true);
  });

  it('un fallo pasajero del puente es TransientError y conserva el mensaje', async () => {
    bridge.alphaDaily.mockRejectedValue(Object.assign(new Error('Demasiadas consultas'), { code: 'temporary' }));
    const error = await fetchAlphaCandles('CA:RY', '1d').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TransientError);
    expect((error as Error).message).toBe('Demasiadas consultas');
  });

  it('un error definitivo del puente llega tal cual', async () => {
    bridge.alphaDaily.mockRejectedValue(new Error('Alpha Vantage no reconoce el valor o la clave'));
    const error = await fetchAlphaCandles('CA:TD', '1d').catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(TransientError);
    expect((error as Error).message).toBe('Alpha Vantage no reconoce el valor o la clave');
  });
});
