import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAlerts, newAlert, saveAlerts } from './alerts';
import { ALPHA_KEY_STORAGE } from './alphavantage';
import type { KV } from './drawings';
import { checkWatched, hasActiveAlerts, pollableStocks } from './watchAlerts';

const memStore = (): KV => {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

describe('alertas de la watchlist', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('consulta Toronto con la clave de Alpha Vantage aunque falte la de Twelve Data', () => {
    const store = memStore();
    vi.stubGlobal('localStorage', store);
    const symbols = ['BTCUSDT', 'US:AAPL', 'CA:FFH'];
    expect(pollableStocks(symbols, '')).toEqual([]);
    expect(pollableStocks(symbols, 'td')).toEqual(['US:AAPL', 'CA:FFH']);
    store.setItem(ALPHA_KEY_STORAGE, 'av');
    expect(pollableStocks(symbols, '')).toEqual(['CA:FFH']);
  });

  it('dispara una vez las de cualquier símbolo vigilado', () => {
    const store = memStore();
    saveAlerts(store, 'BTCUSDT', [newAlert('BTCUSDT', 'above', 100, 0, 'a')]);
    saveAlerts(store, 'ETHUSDT', [newAlert('ETHUSDT', 'below', 10, 0, 'b')]);
    const prev = new Map<string, number>();
    expect(checkWatched(store, { BTCUSDT: 90, ETHUSDT: 11 }, prev, 1)).toEqual([]);
    expect(checkWatched(store, { BTCUSDT: 101, ETHUSDT: 9 }, prev, 2).map((n) => n.id)).toEqual(['a', 'b']);
    expect(loadAlerts(store, 'ETHUSDT')[0].firedAt).toBe(2);
    expect(hasActiveAlerts(store, 'BTCUSDT')).toBe(false);
    expect(checkWatched(store, { BTCUSDT: 90 }, prev, 3)).toEqual([]);
  });
});
