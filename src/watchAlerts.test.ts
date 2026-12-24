import { describe, expect, it } from 'vitest';
import { loadAlerts, newAlert, saveAlerts } from './alerts';
import type { KV } from './drawings';
import { checkWatched, hasActiveAlerts } from './watchAlerts';

const memStore = (): KV => {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

describe('alertas de la watchlist', () => {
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
