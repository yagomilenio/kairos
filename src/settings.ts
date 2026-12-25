import { INTERVALS, type Interval } from './binance';
import type { KV } from './drawings';
import { DEFAULT_CHART_TYPE, isChartType, type ChartType } from './chartTypes';
import { DEFAULT_COLUMN_KEYS, isColumnKey } from './columns';
import { fitInterval } from './market';
import { isStockSymbol } from './stockSymbol';

export interface IndicatorToggles {
  sma20: boolean;
  ema50: boolean;
  boll: boolean;
  volume: boolean;
  rsi: boolean;
  macd: boolean;
  kdj: boolean;
  atr: boolean;
  stoch: boolean;
  cci: boolean;
  willr: boolean;
  momentum: boolean;
  adx: boolean;
}

export interface Settings {
  symbol: string;
  interval: Interval;
  indicators: IndicatorToggles;
  watchlist: string[];
  chartType: ChartType;
  /** Moneda en la que se muestran las acciones. */
  stockCurrency: 'USD' | 'EUR';
  /** Temporalidades de los paneles adicionales, además del principal. */
  extraIntervals: Interval[];
  /** Claves de columna visibles en el screener, en orden. Vacío = solo el símbolo. */
  screenerColumns: string[];
}

export const MAX_EXTRA_PANES = 3;

export const DEFAULT_SETTINGS: Settings = {
  symbol: 'BTCUSDT',
  interval: '1h',
  indicators: { sma20: true, ema50: false, boll: false, volume: true, rsi: false, macd: false, kdj: false, atr: false, stoch: false, cci: false, willr: false, momentum: false, adx: false },
  watchlist: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'],
  chartType: DEFAULT_CHART_TYPE,
  stockCurrency: 'USD',
  extraIntervals: [],
  screenerColumns: [...DEFAULT_COLUMN_KEYS],
};

export const SETTINGS_KEY = 'kairos:settings';
const SYMBOL_RE = /^[A-Z0-9]{2,20}$/;

export const normalizeSymbol = (s: string) => s.trim().toUpperCase();
export const isValidSymbol = (s: string) => {
  const n = normalizeSymbol(s);
  return SYMBOL_RE.test(n) || isStockSymbol(n);
};

/** Mezcla lo guardado con los valores por defecto, descartando lo inválido. */
export function sanitize(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const symbol = typeof r.symbol === 'string' && isValidSymbol(r.symbol) ? normalizeSymbol(r.symbol) : d.symbol;
  const interval = (INTERVALS as readonly string[]).includes(r.interval as string) ? (r.interval as Interval) : d.interval;
  const ind = (r.indicators && typeof r.indicators === 'object' ? r.indicators : {}) as Record<string, unknown>;
  const indicators = { ...d.indicators };
  for (const k of Object.keys(indicators) as (keyof IndicatorToggles)[]) {
    if (typeof ind[k] === 'boolean') indicators[k] = ind[k] as boolean;
  }
  let watchlist = d.watchlist;
  if (Array.isArray(r.watchlist)) {
    watchlist = [...new Set(r.watchlist.filter((x): x is string => typeof x === 'string' && isValidSymbol(x)).map(normalizeSymbol))];
  }
  const chartType = isChartType(r.chartType) ? r.chartType : d.chartType;
  const stockCurrency = r.stockCurrency === 'EUR' ? 'EUR' : 'USD';
  const screenerColumns = Array.isArray(r.screenerColumns)
    ? [...new Set(r.screenerColumns.filter(isColumnKey))]
    : [...d.screenerColumns];
  const extraIntervals = Array.isArray(r.extraIntervals)
    ? r.extraIntervals.filter((x): x is Interval => (INTERVALS as readonly unknown[]).includes(x)).slice(0, MAX_EXTRA_PANES)
    : [];
  return { extraIntervals: extraIntervals.map((iv) => fitInterval(symbol, iv)), symbol, interval: fitInterval(symbol, interval), indicators, watchlist, chartType, screenerColumns, stockCurrency };
}

/**
 * Lo que otra pestaña ha guardado y vale para todas. El símbolo y las temporalidades son de cada
 * pestaña. Sin cambios devuelve `current` tal cual: así no se vuelve a guardar y no hay rebote.
 */
export function adoptShared(current: Settings, stored: Settings): Settings {
  const { symbol, interval, extraIntervals } = current;
  const next: Settings = { ...stored, symbol, interval, extraIntervals };
  const keys = Object.keys(next) as (keyof Settings)[];
  return keys.every((k) => JSON.stringify(next[k]) === JSON.stringify(current[k])) ? current : next;
}

export function loadSettings(store: KV): Settings {
  try {
    const raw = store.getItem(SETTINGS_KEY);
    return sanitize(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitize(null);
  }
}

/** Devuelve false si no se ha podido escribir: entonces sigue lo anterior. */
export function saveSettings(store: KV, s: Settings): boolean {
  try {
    store.setItem(SETTINGS_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false; // almacenamiento lleno o bloqueado
  }
}

export function addToWatchlist(list: string[], symbol: string): string[] {
  const s = normalizeSymbol(symbol);
  return isValidSymbol(s) && !list.includes(s) ? [...list, s] : list;
}

export function removeFromWatchlist(list: string[], symbol: string): string[] {
  const s = normalizeSymbol(symbol);
  return list.filter((x) => x !== s);
}
