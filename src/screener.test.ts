import { describe, expect, it } from 'vitest';
import type { Candle } from './indicators';
import {
  analyze,
  dropOpenCandle,
  mapPool,
  percentB,
  rate,
  relativeVolume,
  sortRows,
  trendOf,
  type ScreenerMetrics,
  type ScreenerRow,
} from './screener';

const candle = (i: number, close: number, volume = 100): Candle => ({
  time: i * 1000,
  open: close,
  high: close,
  low: close,
  close,
  volume,
});
/** Rampa 1, 2, ..., n. */
const ramp = (n: number, volume = 100) => Array.from({ length: n }, (_, i) => candle(i, i + 1, volume));
const flat = (n: number, price: number, volume = 100) => Array.from({ length: n }, (_, i) => candle(i, price, volume));

describe('percentB', () => {
  it('mide la posición dentro de las bandas', () => {
    expect(percentB(110, 120, 100)).toBeCloseTo(0.5, 12);
    expect(percentB(120, 120, 100)).toBeCloseTo(1, 12);
    expect(percentB(100, 120, 100)).toBeCloseTo(0, 12);
    expect(percentB(95, 120, 100)).toBeCloseTo(-0.25, 12);
    expect(percentB(130, 120, 100)).toBeCloseTo(1.5, 12);
  });
  it('devuelve null con bandas planas en vez de dividir por cero', () => {
    expect(percentB(5, 5, 5)).toBeNull();
    expect(percentB(0, 0, 0)).toBeNull();
  });
  it('devuelve null con entradas no finitas', () => {
    expect(percentB(Number.NaN, 2, 1)).toBeNull();
    expect(percentB(1, Number.POSITIVE_INFINITY, 1)).toBeNull();
  });
});

describe('relativeVolume', () => {
  it('compara la última vela con la media de las anteriores', () => {
    expect(relativeVolume([10, 10, 10, 30], 3)).toBeCloseTo(3, 12);
    expect(relativeVolume([10, 20, 30, 20], 3)).toBeCloseTo(1, 12); // media 20, último 20
  });
  it('la vela actual no entra en la media', () => {
    expect(relativeVolume([100, 1, 1, 1, 2], 3)).toBeCloseTo(2, 12); // media de [1,1,1], no [100,1,1]
  });
  it('devuelve null con datos insuficientes', () => {
    expect(relativeVolume([1, 2, 3], 3)).toBeNull();
    expect(relativeVolume([], 3)).toBeNull();
  });
  it('volumen cero: media 0 -> null; última vela a 0 -> RVOL 0', () => {
    expect(relativeVolume([0, 0, 0, 5], 3)).toBeNull();
    expect(relativeVolume([2, 2, 2, 0], 3)).toBe(0);
  });
});

describe('trendOf', () => {
  it('compara EMA rápida con lenta', () => {
    expect(trendOf(2, 1)).toBe('up');
    expect(trendOf(1, 2)).toBe('down');
    expect(trendOf(1, 1)).toBe('flat');
    expect(trendOf(1, 1 + 1e-15)).toBe('flat');
  });
  it('null si falta alguna', () => {
    expect(trendOf(null, 1)).toBeNull();
    expect(trendOf(1, null)).toBeNull();
  });
});

describe('rate', () => {
  const base = { trend: 'flat', macdHist: 0, rsi: 50, percentB: 0.5 } as const;
  it('suma +4 -> muy alcista', () => {
    expect(rate({ trend: 'up', macdHist: 1, rsi: 20, percentB: -0.1 })).toEqual({ score: 4, level: 'strong_bull' });
  });
  it('suma -4 -> muy bajista', () => {
    expect(rate({ trend: 'down', macdHist: -1, rsi: 80, percentB: 1.2 })).toEqual({ score: -4, level: 'strong_bear' });
  });
  it('niveles intermedios y neutral', () => {
    expect(rate({ ...base, trend: 'up', macdHist: 1 })).toEqual({ score: 2, level: 'bull' });
    expect(rate({ ...base, trend: 'down', macdHist: -1 })).toEqual({ score: -2, level: 'bear' });
    expect(rate({ ...base, trend: 'up', macdHist: -1 })).toEqual({ score: 0, level: 'neutral' });
    expect(rate({ trend: 'up', macdHist: 1, rsi: 20, percentB: 0.5 })).toEqual({ score: 3, level: 'strong_bull' });
  });
  it('los umbrales son estrictos (RSI 30/70 y %B 0/1 no puntúan)', () => {
    expect(rate({ ...base, rsi: 70 })?.score).toBe(0);
    expect(rate({ ...base, rsi: 30 })?.score).toBe(0);
    expect(rate({ ...base, percentB: 1 })?.score).toBe(0);
    expect(rate({ ...base, percentB: 0 })?.score).toBe(0);
  });
  it('una señal sin datos suma 0 si quedan al menos 3', () => {
    expect(rate({ trend: 'up', macdHist: 1, rsi: 50, percentB: null })).toEqual({ score: 2, level: 'bull' });
  });
  it('devuelve null con menos de 3 señales', () => {
    expect(rate({ trend: 'up', macdHist: 1, rsi: null, percentB: null })).toBeNull();
    expect(rate({ trend: null, macdHist: null, rsi: null, percentB: null })).toBeNull();
  });
});

describe('analyze', () => {
  it('serie vacía: todo null', () => {
    const m = analyze([]);
    expect(Object.values(m).every((v) => v === null)).toBe(true);
  });

  it('datos insuficientes: solo precio, sin rating', () => {
    const m = analyze(ramp(10));
    expect(m.price).toBe(10);
    expect(m.rsi).toBeNull(); // necesita 15 velas
    expect(m.emaFast).toBeNull(); // 20
    expect(m.emaSlow).toBeNull(); // 50
    expect(m.trend).toBeNull();
    expect(m.macdHist).toBeNull(); // 34
    expect(m.percentB).toBeNull(); // 20
    expect(m.rvol).toBeNull(); // 21
    expect(m.rating).toBeNull();
  });

  it('rampa 1..60: valores de referencia calculados a mano', () => {
    const m = analyze(ramp(60));
    expect(m.price).toBe(60);
    // Sin pérdidas, RSI = 100.
    expect(m.rsi).toBe(100);
    // El retardo de una EMA sobre una rampa de pendiente 1 es constante: (n-1)/2.
    expect(m.emaFast).toBeCloseTo(60 - 9.5, 8);
    expect(m.emaSlow).toBeCloseTo(60 - 24.5, 8);
    expect(m.trend).toBe('up');
    // MACD = (26-12)/2 = 7 constante, señal 7 -> histograma 0.
    expect(m.macdHist).toBe(0);
    // Volumen constante -> RVOL 1.
    expect(m.rvol).toBeCloseTo(1, 12);
    // Últimas 20 velas: 41..60 -> media 50.5, varianza poblacional (20^2-1)/12 = 33.25.
    // %B = 0.5 + (60 - 50.5) / (4 * sd)
    expect(m.percentB).toBeCloseTo(0.5 + 9.5 / (4 * Math.sqrt(33.25)), 8);
    // tendencia +1, MACD 0, RSI 100 -> -1, %B ~0.91 -> 0
    expect(m.rating).toEqual({ score: 0, level: 'neutral' });
  });

  it('RVOL con pico de volumen en la última vela', () => {
    const c = ramp(60);
    c[59] = { ...c[59], volume: 300 };
    expect(analyze(c).rvol).toBeCloseTo(3, 12);
  });

  it('volumen cero en toda la serie: RVOL null, resto calculado', () => {
    const m = analyze(ramp(60, 0));
    expect(m.rvol).toBeNull();
    expect(m.rsi).toBe(100);
    expect(m.trend).toBe('up');
  });

  it.each([5, 0.1, 1e-7])('bandas planas (precio constante %s): %B null, sin NaN ni Infinity', (p) => {
    const m = analyze(flat(60, p));
    expect(m.percentB).toBeNull();
    expect(m.rsi).toBe(50);
    expect(m.trend).toBe('flat');
    expect(m.macdHist).toBe(0);
    expect(m.rvol).toBeCloseTo(1, 12);
    const nums = [m.price, m.rsi, m.macdHist, m.emaFast, m.emaSlow, m.rvol, m.percentB];
    expect(nums.every((v) => v === null || Number.isFinite(v))).toBe(true);
    // tendencia plana 0 + MACD 0 + RSI 50 -> 0; %B sin dato
    expect(m.rating).toEqual({ score: 0, level: 'neutral' });
  });
});

describe('dropOpenCandle', () => {
  const cs = [candle(0, 1), { ...candle(1, 2), time: 60_000 }, { ...candle(2, 3), time: 120_000 }];
  it('descarta la última vela si aún no ha cerrado', () => {
    expect(dropOpenCandle(cs, '1m', 150_000)).toHaveLength(2);
  });
  it('conserva la última vela si ya cerró', () => {
    expect(dropOpenCandle(cs, '1m', 180_000)).toHaveLength(3);
  });
  it('en 1M respeta el mes natural: a 31 de diciembre sigue abierta', () => {
    const dec = [{ ...candle(0, 1), time: Date.UTC(2026, 11, 1) }];
    expect(dropOpenCandle(dec, '1M', Date.UTC(2026, 11, 31, 12))).toHaveLength(0);
    expect(dropOpenCandle(dec, '1M', Date.UTC(2027, 0, 1))).toHaveLength(1);
  });
  it('no falla con lista vacía ni muta la entrada', () => {
    expect(dropOpenCandle([], '1m', 0)).toEqual([]);
    dropOpenCandle(cs, '1m', 150_000);
    expect(cs).toHaveLength(3);
  });
});

describe('sortRows', () => {
  const empty = analyze([]);
  const ok = (symbol: string, over: Partial<ScreenerMetrics>): ScreenerRow => ({
    symbol,
    status: 'ok',
    metrics: { ...empty, ...over },
  });
  const rows: ScreenerRow[] = [
    ok('A', { rsi: 30 }),
    ok('B', { rsi: 70 }),
    ok('C', { rsi: null }),
    { symbol: 'D', status: 'loading' },
    { symbol: 'E', status: 'error', error: 'boom' },
  ];
  const names = (r: ScreenerRow[]) => r.map((x) => x.symbol).join('');

  it('ordena numéricamente y deja siempre al final lo que no tiene valor', () => {
    expect(names(sortRows(rows, 'rsi', 'asc'))).toBe('ABCDE');
    expect(names(sortRows(rows, 'rsi', 'desc'))).toBe('BACDE');
  });
  it('ordena por símbolo en ambos sentidos', () => {
    expect(names(sortRows(rows, 'symbol', 'asc'))).toBe('ABCDE');
    expect(names(sortRows(rows, 'symbol', 'desc'))).toBe('EDCBA');
  });
  it('ordena tendencia y rating por su orden lógico', () => {
    const t = [ok('U', { trend: 'up' }), ok('F', { trend: 'flat' }), ok('W', { trend: 'down' })];
    expect(names(sortRows(t, 'trend', 'desc'))).toBe('UFW');
    const r = [
      ok('X', { rating: { score: -2, level: 'bear' } }),
      ok('Y', { rating: { score: 3, level: 'strong_bull' } }),
      ok('Z', { rating: { score: 0, level: 'neutral' } }),
    ];
    expect(names(sortRows(r, 'rating', 'desc'))).toBe('YZX');
  });
  it('no muta la entrada', () => {
    const copy = [...rows];
    sortRows(rows, 'rsi', 'desc');
    expect(rows).toEqual(copy);
  });
});

describe('mapPool', () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('limita la concurrencia y conserva el orden de resultados', async () => {
    let active = 0;
    let peak = 0;
    const res = await mapPool([1, 2, 3, 4, 5], 2, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await sleep(5);
      active--;
      return n * 10;
    });
    expect(peak).toBe(2);
    expect(res.map((r) => (r.status === 'fulfilled' ? r.value : null))).toEqual([10, 20, 30, 40, 50]);
  });

  it('un fallo no detiene el resto', async () => {
    const res = await mapPool(['a', 'b', 'c'], 2, async (s) => {
      if (s === 'b') throw new Error('falla b');
      return s;
    });
    expect(res.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  });

  it('límite 0 o lista vacía no cuelga', async () => {
    expect(await mapPool([], 3, async () => 1)).toEqual([]);
    const res = await mapPool([1, 2], 0, async (n) => n);
    expect(res.map((r) => (r.status === 'fulfilled' ? r.value : null))).toEqual([1, 2]);
  });
});
