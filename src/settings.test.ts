import { describe, expect, it } from 'vitest';
import { DEFAULT_COLUMN_KEYS, isColumnKey } from './columns';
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

describe('screenerColumns', () => {
  it('ajustes antiguos sin el campo usan las columnas por defecto', () => {
    const s = mem();
    s.setItem('kairos:settings', JSON.stringify({ symbol: 'ETHUSDT' }));
    expect(loadSettings(s).screenerColumns).toEqual([...DEFAULT_COLUMN_KEYS]);
  });

  it('un valor que no es array cae al valor por defecto', () => {
    expect(sanitize({ screenerColumns: 'price' }).screenerColumns).toEqual([...DEFAULT_COLUMN_KEYS]);
    expect(sanitize({ screenerColumns: null }).screenerColumns).toEqual([...DEFAULT_COLUMN_KEYS]);
    expect(sanitize({ screenerColumns: { price: true } }).screenerColumns).toEqual([...DEFAULT_COLUMN_KEYS]);
  });

  it('un array vacío es válido (el usuario puede ocultar todo)', () => {
    expect(sanitize({ screenerColumns: [] }).screenerColumns).toEqual([]);
  });

  it('descarta claves desconocidas y no-string conservando el orden', () => {
    const r = sanitize({ screenerColumns: ['rvol', 'noExiste', 7, null, 'price', 'rsi'] });
    expect(r.screenerColumns).toEqual(['rvol', 'price', 'rsi']);
  });

  it('elimina duplicados', () => {
    const r = sanitize({ screenerColumns: ['rsi', 'price', 'rsi', 'price'] });
    expect(r.screenerColumns).toEqual(['rsi', 'price']);
  });

  it('todas las claves por defecto existen en el registro de columnas', () => {
    for (const k of DEFAULT_COLUMN_KEYS) expect(isColumnKey(k)).toBe(true);
  });

  it('sanitize es idempotente (evita falsos cambios en saveSettingsTracked)', () => {
    const once = sanitize({ screenerColumns: ['rsi', 'zzz', 'rsi', 'price'] });
    expect(sanitize(once)).toEqual(once);
  });

  it('guarda y recupera una selección personalizada', () => {
    const s = mem();
    const v = { ...DEFAULT_SETTINGS, screenerColumns: ['rvol', 'price'] };
    saveSettings(s, v);
    expect(loadSettings(s).screenerColumns).toEqual(['rvol', 'price']);
  });

  it('el valor por defecto no comparte referencia con DEFAULT_SETTINGS', () => {
    const a = sanitize({});
    a.screenerColumns.push('rsi');
    expect(DEFAULT_SETTINGS.screenerColumns).toEqual([...DEFAULT_COLUMN_KEYS]);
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
