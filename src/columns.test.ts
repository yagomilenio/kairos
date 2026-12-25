import { describe, expect, it } from 'vitest';
import type { CoinMarket } from './coingecko';
import {
  COLUMN_BY_KEY,
  COLUMNS,
  columnLabel,
  computeRow,
  DAY_MS,
  DEFAULT_COLUMN_KEYS,
  formatValue,
  isColumnKey,
  requirements,
  signClass,
  sortNullsLast,
  type RowContext,
} from './columns';
import type { Candle } from './indicators';
import { PERF_PERIODS } from './marketStats';
import type { Ticker24h } from './ticker';

const NOW = 1_800_000_000_000;
const bar = (time: number, close: number, volume = 10): Candle => ({ time, open: close, high: close + 1, low: close - 1, close, volume });
/** n velas diarias que terminan en NOW - 1 h (la última sigue abierta). */
const daily = (n: number, close: (i: number) => number = (i) => 100 + i, volume = 10): Candle[] =>
  Array.from({ length: n }, (_, i) => bar(NOW - 3_600_000 - (n - 1 - i) * DAY_MS, close(i), volume));

const tick = (over: Partial<Ticker24h> = {}): Ticker24h => ({
  symbol: 'BTCUSDT',
  lastPrice: 100,
  priceChangePercent: 2.5,
  openPrice: 98,
  highPrice: 110,
  lowPrice: 90,
  prevClosePrice: 98,
  weightedAvgPrice: 100,
  volume: 5,
  quoteVolume: 1_234_000_000,
  bidPrice: 99.99,
  askPrice: 100.01,
  trades: 1500,
  ...over,
});

const market = (over: Partial<CoinMarket> = {}): CoinMarket => ({
  id: 'x',
  symbol: 'x',
  name: 'X',
  marketCap: 1e9,
  rank: 7,
  fdv: 2e9,
  circulatingSupply: 50,
  totalSupply: 100,
  maxSupply: 100,
  ath: 200,
  atl: 50,
  ...over,
});

describe('registro de columnas', () => {
  it('las claves son únicas y todas tienen etiqueta, título y fuente', () => {
    const keys = COLUMNS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of COLUMNS) {
      expect(c.label).not.toBe('');
      expect(c.title).not.toBe('');
      expect(c.needs.length).toBeGreaterThan(0);
    }
  });

  it('hay una columna por cada periodo de PERF_PERIODS, con el histórico justo', () => {
    for (const [k, days] of Object.entries(PERF_PERIODS)) {
      expect(COLUMN_BY_KEY[k]?.dailyDays).toBe(days + 1);
    }
  });

  it('las columnas por defecto existen y conservan las claves antiguas', () => {
    expect(DEFAULT_COLUMN_KEYS.every(isColumnKey)).toBe(true);
    expect(DEFAULT_COLUMN_KEYS).toEqual(['price', 'rsi', 'macdHist', 'trend', 'rvol', 'percentB', 'rating']);
  });

  it('isColumnKey rechaza claves heredadas del prototipo', () => {
    expect(isColumnKey('toString')).toBe(false);
    expect(isColumnKey('symbol')).toBe(false);
  });
});

describe('requirements', () => {
  it('solo indicadores: no pide ticker, mercado ni histórico diario', () => {
    expect(requirements(['rsi', 'adx'])).toEqual({ interval: true, ticker: false, markets: false, dailyDays: 0, btc: false });
  });

  it('toma el histórico diario máximo y pide BTC para la beta', () => {
    const r = requirements(['perf10y', 'beta90', 'vol30']);
    expect(r.dailyDays).toBe(3651);
    expect(r.btc).toBe(true);
    expect(r.interval).toBe(false);
  });

  it('distAth necesita CoinGecko y el ticker, y una clave desconocida se ignora', () => {
    const r = requirements(['distAth', 'noExiste']);
    expect(r.markets).toBe(true);
    expect(r.ticker).toBe(true);
    expect(r.dailyDays).toBe(0);
  });

  it('sin columnas no pide nada', () => {
    expect(requirements([])).toEqual({ interval: false, ticker: false, markets: false, dailyDays: 0, btc: false });
  });
});

describe('computeRow', () => {
  it('con fuentes sin cargar devuelve null y no lanza', () => {
    const keys = COLUMNS.map((c) => c.key);
    const out = computeRow(keys, { now: NOW });
    expect(Object.keys(out)).toHaveLength(keys.length);
    expect(Object.values(out).every((v) => v === null)).toBe(true);
  });

  it('columnas del ticker', () => {
    const out = computeRow(['change24h', 'range24h', 'spread', 'quoteVol24h', 'trades24h'], { ticker: tick(), now: NOW });
    expect(out.change24h).toBe(2.5);
    expect(out.range24h).toBeCloseTo(50, 10);
    expect(out.spread).toBeCloseTo((0.02 / 100) * 100, 6);
    expect(out.quoteVol24h).toBe(1_234_000_000);
    expect(out.trades24h).toBe(1500);
  });

  it('rendimiento 1D desde velas diarias', () => {
    const d = [bar(NOW - 2 * DAY_MS, 100), bar(NOW - DAY_MS, 110)];
    expect(computeRow(['perf1d'], { daily: d, now: NOW }).perf1d).toBeCloseTo(10, 10);
  });

  it('el volumen medio 30d ignora la vela diaria abierta', () => {
    const d = daily(31, (i) => 100 + i, 10);
    d[d.length - 1] = { ...d[d.length - 1], volume: 1000 };
    expect(computeRow(['avgVol30'], { daily: d, now: NOW }).avgVol30).toBe(10);
  });

  it('distancia al ATH y circulante sobre máximo', () => {
    const ctx: RowContext = { ticker: tick({ lastPrice: 100 }), market: market(), now: NOW };
    const out = computeRow(['distAth', 'distAtl', 'circOfMax', 'rank'], ctx);
    expect(out.distAth).toBeCloseTo(-50, 10);
    expect(out.distAtl).toBeCloseTo(100, 10);
    expect(out.circOfMax).toBe(50);
    expect(out.rank).toBe(7);
  });

  it('distancia al ATH y ATL es null en pares que no cotizan en dólares', () => {
    for (const symbol of ['ETHBTC', 'BTCEUR']) {
      const out = computeRow(['distAth', 'distAtl'], { ticker: tick({ symbol }), market: market(), now: NOW });
      expect(out.distAth).toBeNull();
      expect(out.distAtl).toBeNull();
    }
  });

  it('sin suministro máximo, % circulante es null; con CoinGecko null, todo null', () => {
    expect(computeRow(['circOfMax'], { market: market({ maxSupply: null }), now: NOW }).circOfMax).toBeNull();
    const out = computeRow(['marketCap', 'distAth'], { market: null, ticker: tick(), now: NOW });
    expect(out.marketCap).toBeNull();
    expect(out.distAth).toBeNull();
  });

  it('beta sin las velas de BTC es null y con ellas, 1 frente a sí mismo', () => {
    const d = daily(100, (i) => 100 * Math.exp(0.01 * Math.sin(i) + 0.001 * i));
    expect(computeRow(['beta90'], { daily: d, now: NOW }).beta90).toBeNull();
    expect(computeRow(['beta90'], { daily: d, btcDaily: d, now: NOW }).beta90).toBeCloseTo(1, 10);
  });

  it('indicadores sobre velas del intervalo', () => {
    const candles = daily(80, (i) => 100 + i);
    const out = computeRow(['atrPct', 'stochK', 'cci', 'willR', 'mom', 'adx'], { candles, now: NOW });
    for (const v of Object.values(out)) expect(v).not.toBeNull();
    expect(out.mom).toBe(10);
  });
});

describe('formatValue', () => {
  it('null es raya', () => {
    expect(formatValue('pct', null)).toBe('—');
  });

  it('porcentajes con y sin signo', () => {
    expect(formatValue('pct', 2.5)).toBe('+2,50%');
    expect(formatValue('pct', -1)).toBe('-1,00%');
    expect(formatValue('pctPlain', 12.345)).toBe('12,35%');
    expect(formatValue('pct3', 0.0123)).toBe('0,012%');
  });

  it('cantidades compactas', () => {
    expect(formatValue('compact', 1_234_000_000)).toBe('1,23B');
    expect(formatValue('compact', 5_600_000)).toBe('5,60M');
    expect(formatValue('compact', 1500)).toBe('1,50K');
    expect(formatValue('compact', 42)).toBe('42,00');
  });

  it('precio, múltiplo y entero', () => {
    expect(formatValue('price', 47082.012)).toBe('47.082,01');
    expect(formatValue('price', 2.5)).toBe('2,5000');
    expect(formatValue('price', 463.1)).toBe('463,10');
    expect(formatValue('price', 60.5)).toBe('60,50');
    expect(formatValue('multiple', 1.5)).toBe('1,50x');
    expect(formatValue('int', 6.9)).toBe('7');
  });

  it('tendencia y rating usan el mismo nivel que el cálculo', () => {
    expect(formatValue('trend', 1)).toBe('Alcista');
    expect(formatValue('trend', 0)).toBe('Plana');
    expect(formatValue('rating', 3)).toBe('Muy alcista (+3)');
    expect(formatValue('rating', -1)).toBe('Bajista (-1)');
    expect(formatValue('rating', 0)).toBe('Neutral (0)');
  });
});

describe('signClass y orden', () => {
  it('solo colorea las columnas con signo', () => {
    expect(signClass(COLUMN_BY_KEY.change24h, 1)).toBe('pos');
    expect(signClass(COLUMN_BY_KEY.change24h, -1)).toBe('neg');
    expect(signClass(COLUMN_BY_KEY.change24h, 0)).toBe('');
    expect(signClass(COLUMN_BY_KEY.rsi, 50)).toBe('');
    expect(signClass(COLUMN_BY_KEY.change24h, null)).toBe('');
  });

  it('el ranking se ordena primero ascendente (1 es el mejor)', () => {
    expect(COLUMN_BY_KEY.rank.firstDir).toBe('asc');
  });

  it('los null van al final en ambas direcciones', () => {
    const rows = [{ v: 2 }, { v: null }, { v: 5 }, { v: 1 }];
    const get = (r: { v: number | null }) => r.v;
    expect(sortNullsLast(rows, get, 'asc').map(get)).toEqual([1, 2, 5, null]);
    expect(sortNullsLast(rows, get, 'desc').map(get)).toEqual([5, 2, 1, null]);
  });
});

describe('velas diarias y medianoche UTC', () => {
  const today = Math.floor(NOW / DAY_MS) * DAY_MS;
  const series = (n: number, lastDay: number) =>
    Array.from({ length: n }, (_, i) => {
      const day = lastDay - (n - 1 - i) * DAY_MS;
      return bar(day, 100 + ((day / DAY_MS) % 7));
    });

  it('avgVol30 descarta la vela que estaba abierta al descargar', () => {
    const candles = series(32, today);
    candles[31] = { ...candles[31], volume: 1 };
    const ctx: RowContext = { daily: candles, dailyAt: today + DAY_MS - 10_000, now: today + DAY_MS + 10_000 };
    expect(COLUMN_BY_KEY.avgVol30.compute(ctx)).toBe(10);
  });

  it('beta90 aguanta un día de desfase entre el activo y BTC', () => {
    const n = COLUMN_BY_KEY.beta90.dailyDays as number;
    const ctx: RowContext = { daily: series(n, today + DAY_MS), btcDaily: series(n, today), now: today + DAY_MS + 10_000 };
    expect(COLUMN_BY_KEY.beta90.compute(ctx)).not.toBeNull();
  });
});

describe('columnLabel', () => {
  it('pone el intervalo solo en la columna de cierre', () => {
    const by = (key: string) => COLUMNS.find((c) => c.key === key)!;
    expect(columnLabel(by('price'), '1h')).toBe('Cierre 1h');
    expect(columnLabel(by('price'), '4h')).toBe('Cierre 4h');
    expect(columnLabel(by('last'), '1h')).toBe('Último');
  });
});
