import { describe, expect, it } from 'vitest';
import type { KV } from './drawings';
import {
  addToWatchlist,
  DEFAULT_SETTINGS,
  isValidSymbol,
  loadSettings,
  removeFromWatchlist,
  sanitize,
  saveSettings,
} from './settings';

const mem = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

describe('settings', () => {
  it('sin datos devuelve los valores por defecto', () => {
    expect(loadSettings(mem())).toEqual(DEFAULT_SETTINGS);
  });

  it('guarda y recupera', () => {
    const s = mem();
    const v = { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT', interval: '4h' as const };
    saveSettings(s, v);
    expect(loadSettings(s)).toEqual(v);
  });

  it('descarta valores inválidos pero conserva los válidos', () => {
    const r = sanitize({
      symbol: 'bad symbol!',
      interval: '3m',
      indicators: { rsi: true, macd: 'yes' },
      watchlist: ['ethusdt', 'ETHUSDT', 42, 'x y'],
    });
    expect(r.symbol).toBe(DEFAULT_SETTINGS.symbol);
    expect(r.interval).toBe(DEFAULT_SETTINGS.interval);
    expect(r.indicators.rsi).toBe(true);
    expect(r.indicators.macd).toBe(DEFAULT_SETTINGS.indicators.macd);
    expect(r.watchlist).toEqual(['ETHUSDT']);
  });

  it('datos antiguos sin chartType usan el valor por defecto', () => {
    const s = mem();
    s.setItem('kairos:settings', JSON.stringify({ symbol: 'ETHUSDT', interval: '4h' }));
    const r = loadSettings(s);
    expect(r.symbol).toBe('ETHUSDT');
    expect(r.chartType).toBe(DEFAULT_SETTINGS.chartType);
  });

  it('conserva un chartType válido y descarta uno inválido', () => {
    expect(sanitize({ chartType: 'heikin' }).chartType).toBe('heikin');
    expect(sanitize({ chartType: 'renko' }).chartType).toBe(DEFAULT_SETTINGS.chartType);
    expect(sanitize({ chartType: 3 }).chartType).toBe(DEFAULT_SETTINGS.chartType);
  });

  it('compareSymbol: por defecto null, normaliza uno válido y descarta lo inválido', () => {
    expect(DEFAULT_SETTINGS.compareSymbol).toBeNull();
    expect(sanitize({ compareSymbol: ' ethusdt ' }).compareSymbol).toBe('ETHUSDT');
    expect(sanitize({ compareSymbol: 'no valido' }).compareSymbol).toBeNull();
    expect(sanitize({ compareSymbol: 7 }).compareSymbol).toBeNull();
    expect(sanitize({}).compareSymbol).toBeNull();
  });

  it('compareSymbol se guarda y se recupera', () => {
    const s = mem();
    const v = { ...DEFAULT_SETTINGS, compareSymbol: 'SOLUSDT' };
    saveSettings(s, v);
    expect(loadSettings(s).compareSymbol).toBe('SOLUSDT');
  });

  it('JSON corrupto cae a los valores por defecto', () => {
    const s = mem();
    s.setItem('kairos:settings', '{no');
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('watchlist', () => {
  it('añade normalizando y sin duplicar', () => {
    let l = ['BTCUSDT'];
    l = addToWatchlist(l, ' ethusdt ');
    l = addToWatchlist(l, 'ETHUSDT');
    l = addToWatchlist(l, 'no valido');
    expect(l).toEqual(['BTCUSDT', 'ETHUSDT']);
  });
  it('quita un símbolo', () => {
    expect(removeFromWatchlist(['BTCUSDT', 'ETHUSDT'], 'btcusdt')).toEqual(['ETHUSDT']);
  });
  it('valida símbolos', () => {
    expect(isValidSymbol('BTCUSDT')).toBe(true);
    expect(isValidSymbol('BTC/USDT')).toBe(false);
    expect(isValidSymbol('')).toBe(false);
  });
});
