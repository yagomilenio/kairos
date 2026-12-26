import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAlerts, newAlert, saveAlerts } from './alerts';
import { ALPHA_KEY_STORAGE } from './alphavantage';
import type { KV } from './drawings';
import { saveFailed } from './backup';
import { checkWatched, hasActiveAlerts, pollableStocks, pollStocks, stockAlertPrice } from './watchAlerts';
import { lastSessionDay } from './marketCalendar';
import { POLLS_KEY, resetAlertPolls } from './quota';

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
    expect(checkWatched(store, { BTCUSDT: 90, ETHUSDT: 11 }, 1)).toEqual([]);
    expect(checkWatched(store, { BTCUSDT: 101, ETHUSDT: 9 }, 2).map((n) => n.id)).toEqual(['a', 'b']);
    expect(loadAlerts(store, 'ETHUSDT')[0].firedAt).toBe(2);
    expect(hasActiveAlerts(store, 'BTCUSDT')).toBe(false);
    expect(checkWatched(store, { BTCUSDT: 90 }, 3)).toEqual([]);
  });
});

describe('cierres caducados de Alpha Vantage', () => {
  afterEach(() => vi.unstubAllGlobals());

  const row = (close: number) => ({ time: lastSessionDay(Date.now()), open: close, high: close, low: close, close, volume: 1 });

  it.each([
    ['CA:NUEVA', 0, 11],
    ['CA:ANTIGUA', 6 * 3_600_000, { price: null, pending: true }],
  ])('%s: solo se evalúa una descarga reciente', async (symbol, age, expected) => {
    const store = memStore();
    vi.stubGlobal('localStorage', store);
    store.setItem(ALPHA_KEY_STORAGE, 'av');
    const id = `kairos:alphavantage:cache:${symbol.slice(3)}:1d`;
    store.setItem(id, JSON.stringify({ at: Date.now() - age, rows: [row(10), row(11)] }));
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    expect(await stockAlertPrice(symbol, '', new AbortController().signal)).toEqual(expected);
  });
});

describe('alertas que no se pueden guardar', () => {
  const flaky = () => {
    const base = memStore();
    let full = false;
    const store: KV = {
      ...base,
      setItem: (k, v) => {
        if (full) throw new Error('lleno');
        base.setItem(k, v);
      },
    };
    return { store, fill: (on: boolean) => void (full = on) };
  };

  it('avisa del fallo de guardado hasta que se consigue escribir', () => {
    const { store, fill } = flaky();
    saveAlerts(store, 'BTCUSDT', [newAlert('BTCUSDT', 'above', 100, 0, 'a')]);
    fill(true);
    expect(checkWatched(store, { BTCUSDT: 101 }, 1)).toHaveLength(1);
    expect(saveFailed()).toBe(true);
    fill(false);
    checkWatched(store, { BTCUSDT: 101 }, 2);
    expect(saveFailed()).toBe(false);
  });

  it('no repite el mismo aviso en cada ronda', () => {
    const { store, fill } = flaky();
    saveAlerts(store, 'BTCUSDT', [newAlert('BTCUSDT', 'above', 100, 0, 'a')]);
    fill(true);
    expect(checkWatched(store, { BTCUSDT: 101 }, 1).map((n) => n.id)).toEqual(['a']);
    expect(checkWatched(store, { BTCUSDT: 101 }, 2)).toEqual([]);
    fill(false);
    checkWatched(store, { BTCUSDT: 101 }, 3);
  });
});

describe('sondeo de acciones', () => {
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    vi.useFakeTimers();
    const store = memStore();
    const asked: string[] = [];
    let fail = false;
    const round = async (iso: string, stocks: string[], s: KV = store) => {
      vi.setSystemTime(new Date(iso));
      asked.length = 0;
      const price = async (x: string) => {
        asked.push(x);
        if (fail) throw new TypeError('Failed to fetch');
        return 1;
      };
      await pollStocks(s, stocks, price, () => {}, new AbortController().signal);
      return [...asked];
    };
    return { store, round, failing: (on: boolean) => void (fail = on) };
  };

  it('repite la ronda del cierre si falla, y solo hasta que sale bien', async () => {
    const { round, failing } = setup();
    await round('2026-12-23T20:55:00Z', ['US:A']);
    failing(true);
    expect(await round('2026-12-23T21:05:00Z', ['US:A'])).toEqual(['US:A']);
    failing(false);
    expect(await round('2026-12-23T21:10:00Z', ['US:A'])).toEqual(['US:A']);
    expect(await round('2026-12-23T21:20:00Z', ['US:A'])).toEqual([]);
  });

  it('deja de insistir en el cierre pasados 20 minutos', async () => {
    const { round, failing } = setup();
    await round('2026-12-23T20:55:00Z', ['US:A']);
    failing(true);
    await round('2026-12-23T21:05:00Z', ['US:A']);
    expect(await round('2026-12-23T21:25:00Z', ['US:A'])).toEqual([]);
  });

  it('consulta enseguida una acción recién incorporada', async () => {
    const { round } = setup();
    await round('2026-12-23T15:00:00Z', ['US:A']);
    expect(await round('2026-12-23T15:00:30Z', ['US:A', 'US:B'])).toEqual(['US:B']);
  });

  it('no vuelve a gastar cupo al recargar', async () => {
    const { store, round } = setup();
    await round('2026-12-23T15:00:00Z', ['US:A']);
    expect(await round('2026-12-23T15:01:00Z', ['US:A'], { ...store })).toEqual([]);
  });

  it.each([
    ['2026-11-26T15:00:00Z', ['CA:B']],
    ['2026-10-12T15:00:00Z', ['US:A']],
    ['2026-07-03T15:00:00Z', ['CA:B']],
    ['2027-06-18T15:00:00Z', ['CA:B']],
    ['2026-12-25T15:00:00Z', []],
  ])('%s: en festivo no consulta esa bolsa', async (iso, expected) => {
    const { round } = setup();
    expect(await round(iso, ['US:A', 'CA:B'])).toEqual(expected);
  });
});

describe('sondeo cancelado', () => {
  afterEach(() => vi.useRealTimers());

  it.each(['falla', 'responde'])('no cuenta como intento si la consulta %s ya cancelada', async (outcome) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T15:00:00Z'));
    const store = memStore();
    const ac = new AbortController();
    const cancelled = async () => {
      ac.abort();
      if (outcome === 'falla') throw new DOMException('cancelada', 'AbortError');
      return 1;
    };
    await pollStocks(store, ['US:A'], cancelled, () => {}, ac.signal);
    const price = vi.fn(async () => 1);
    await pollStocks(store, ['US:A'], price, () => {}, new AbortController().signal);
    expect(price).toHaveBeenCalledTimes(1);
  });

  it('evalúa la caché sin el cierre y sigue pidiéndolo hasta que llega', async () => {
    vi.useFakeTimers();
    const store = memStore();
    const signal = new AbortController().signal;
    const shown: number[] = [];
    let pending = false;
    const price = vi.fn(async () => (pending ? { price: 1, pending: true as const } : 2));
    const round = async (iso: string) => {
      vi.setSystemTime(new Date(iso));
      price.mockClear();
      await pollStocks(store, ['CA:FFH'], price, (p) => shown.push(...Object.values(p)), signal);
      return price.mock.calls.length;
    };
    await round('2026-12-23T20:00:00Z');
    pending = true;
    expect(await round('2026-12-23T21:25:00Z')).toBe(1);
    expect(await round('2026-12-23T23:00:00Z')).toBe(1);
    pending = false;
    expect(await round('2026-12-23T23:30:00Z')).toBe(1);
    expect(await round('2026-12-23T23:40:00Z')).toBe(0);
    expect(shown).toEqual([2, 1, 1, 2]);
    vi.useRealTimers();
  });

  it('al cambiar la clave no espera y conserva las acciones vigiladas', () => {
    const store = memStore();
    store.setItem(POLLS_KEY, JSON.stringify({ 'US:A': { at: 5, ok: 3 } }));
    resetAlertPolls(store);
    expect(JSON.parse(store.getItem(POLLS_KEY)!)).toEqual({ 'US:A': { at: 0, ok: 0 } });
  });

  it('un sondeo en curso no pisa el reinicio por cambio de clave', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T15:00:00Z'));
    const store = memStore();
    const signal = new AbortController().signal;
    const price = async () => {
      resetAlertPolls(store);
      return 1;
    };
    await pollStocks(store, ['US:A'], price, () => {}, signal);
    expect(JSON.parse(store.getItem(POLLS_KEY)!)['US:A']).toEqual({ at: 0, ok: 0 });
    vi.useRealTimers();
  });

  it('un resultado nulo sin pendiente borra la marca anterior', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T23:00:00Z'));
    const store = memStore();
    store.setItem(POLLS_KEY, JSON.stringify({ 'CA:FFH': { at: 1, ok: 0, pending: true } }));
    await pollStocks(store, ['CA:FFH'], async () => null, () => {}, new AbortController().signal);
    expect(JSON.parse(store.getItem(POLLS_KEY)!)['CA:FFH'].pending).toBe(false);
    vi.useRealTimers();
  });
});

describe('cierre del día solo con Alpha Vantage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('lo sigue pidiendo hasta que llega, sin gastar cupo mientras vale la caché', async () => {
    vi.useFakeTimers();
    const store = memStore();
    vi.stubGlobal('localStorage', store);
    store.setItem(ALPHA_KEY_STORAGE, 'av');
    const row = (close: number) => ({ '1. open': close, '2. high': close, '3. low': close, '4. close': close });
    let published = false;
    const fetch = vi.fn(async () => {
      const series = { '2026-12-21': row(10), '2026-12-22': row(11), ...(published ? { '2026-12-23': row(12) } : {}) };
      return new Response(JSON.stringify({ 'Time Series (Daily)': series }));
    });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    const shown: number[] = [];
    const round = async (iso: string) => {
      vi.setSystemTime(new Date(iso));
      await pollStocks(store, ['CA:CIERRE'], (s) => stockAlertPrice(s, '', signal), (p) => shown.push(...Object.values(p)), signal);
    };
    await round('2026-12-23T20:00:00Z');
    published = true;
    await round('2026-12-23T21:25:00Z');
    await round('2026-12-23T23:00:00Z');
    expect(fetch).toHaveBeenCalledTimes(1);
    await round('2026-12-24T02:05:00Z');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(shown).toEqual([12]);
  });
});
