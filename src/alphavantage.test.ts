import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALPHA_KEY_STORAGE, alphaStale, fetchAlphaCandles, parseAlphaSeries, usesAlpha } from './alphavantage';

const body = {
  'Time Series (Daily)': {
    '2026-12-23': { '1. open': '2', '2. high': '3', '3. low': '1', '4. close': '2.5', '5. volume': '10' },
    '2026-12-22': { '1. open': '1', '2. high': '2', '3. low': '1', '4. close': '2', '5. volume': '5' },
  },
};

describe('alphavantage', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ordena de la más antigua a la más nueva', () => {
    expect(parseAlphaSeries(body).map((c) => c.close)).toEqual([2, 2.5]);
  });

  it('muestra el aviso de cupo', () => {
    expect(() => parseAlphaSeries({ Information: '25 requests per day' })).toThrow('consultas de hoy');
    const burst = 'spreading out your requests (1 request per second); free limit 25 requests per day';
    expect(() => parseAlphaSeries({ Information: burst })).toThrow('Demasiadas consultas seguidas');
  });

  it('solo se usa en Toronto y con clave guardada', () => {
    expect(usesAlpha('CA:FFH')).toBe(false);
    store.set(ALPHA_KEY_STORAGE, 'k');
    expect(usesAlpha('CA:FFH')).toBe(true);
    expect(usesAlpha('US:AAPL')).toBe(false);
  });

  it('no enseña la clave que repite el aviso de cupo', async () => {
    store.set(ALPHA_KEY_STORAGE, 'SECRETA123');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ Information: 'API key SECRETA123: premium endpoint' }))));
    await expect(fetchAlphaCandles('CA:RY', '1d')).rejects.toThrow('API key ***: premium endpoint');
  });

  it('pide una vez y luego tira de la caché', async () => {
    store.set(ALPHA_KEY_STORAGE, 'k');
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(body)));
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([fetchAlphaCandles('CA:FFH', '1d'), fetchAlphaCandles('CA:FFH', '1d')]);
    expect((await fetchAlphaCandles('CA:FFH', '1d', 1))[0].close).toBe(2.5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('symbol=FFH.TRT');
  });
});

describe('fallos de Alpha Vantage', () => {
  it('un fallo de red no bloquea el siguiente intento', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchAlphaCandles('CA:SINRED', '1d')).rejects.toThrow('Failed to fetch');
    await expect(fetchAlphaCandles('CA:SINRED', '1d')).rejects.toThrow('Failed to fetch');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rechaza una serie vacía', () => {
    expect(() => parseAlphaSeries({ 'Time Series (Daily)': {} })).toThrow('no tiene datos');
  });
});

describe('espera tras un fallo de Alpha Vantage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['CA:LENTO', () => Promise.reject(new DOMException('lento', 'TimeoutError')), 5],
    ['CA:RAFAGA', async () => new Response(JSON.stringify({ Information: '1 request per second' })), 5],
    ['CA:CUPO', async () => new Response(JSON.stringify({ Information: '25 requests per day' })), 60],
    ['CA:CAIDO', async () => new Response('', { status: 503 }), 5],
  ])('%s se reintenta pasado su plazo', async (symbol, answer, minutes) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(answer);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchAlphaCandles(symbol, '1d')).rejects.toThrow();
    vi.advanceTimersByTime(minutes * 60_000 - 1000);
    await expect(fetchAlphaCandles(symbol, '1d')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    await expect(fetchAlphaCandles(symbol, '1d')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('fecha de las velas semanales y mensuales de Alpha Vantage', () => {
  const row = { '1. open': '1', '2. high': '2', '3. low': '1', '4. close': '2', '5. volume': '5' };
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    store.set(ALPHA_KEY_STORAGE, 'k');
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['1w', 'CA:SEMANA', 'Weekly Time Series', '2026-12-23', '2026-12-21'],
    ['1M', 'CA:MES', 'Monthly Time Series', '2026-12-23', '2026-12-01'],
  ] as const)('%s: se fecha al inicio del periodo', async (interval, symbol, name, date, start) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ [name]: { [date]: row } }))));
    const rows = await fetchAlphaCandles(symbol, interval);
    expect(rows.map((c) => c.time)).toEqual([Date.parse(`${start}T00:00:00Z`)]);
  });

  it('corrige también lo que ya estaba en caché', async () => {
    const time = Date.parse('2026-12-24T00:00:00Z');
    const cached = { time, open: 1, high: 2, low: 1, close: 2, volume: 5 };
    store.set('kairos:alphavantage:cache:VIEJA:1w', JSON.stringify({ at: Date.now(), rows: [cached] }));
    const rows = await fetchAlphaCandles('CA:VIEJA', '1w');
    expect(rows[0].time).toBe(Date.parse('2026-12-21T00:00:00Z'));
  });
});

describe('antigüedad del cierre de Alpha Vantage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['antes de abrir', 'CA:PREVIA', '2026-12-24T12:00:00Z', '2026-12-23', false],
    ['con la sesión abierta', 'CA:ABIERTA', '2026-12-24T16:00:00Z', '2026-12-23', true],
    ['en festivo', 'CA:FESTIVO', '2026-12-28T16:00:00Z', '2026-12-24', false],
    ['tras el puente', 'CA:PUENTE', '2026-12-29T16:00:00Z', '2026-12-24', true],
  ])('recién descargado %s', async (_, symbol, now, date, stale) => {
    vi.useFakeTimers({ now: Date.parse(now) });
    const store = new Map([[ALPHA_KEY_STORAGE, 'k']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    const row = body['Time Series (Daily)']['2026-12-23'];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ 'Time Series (Daily)': { [date]: row } }))));
    await fetchAlphaCandles(symbol, '1d');
    expect(alphaStale(symbol, '1d')).toBe(stale);
  });
});

describe('fallos pasajeros seguidos de Alpha Vantage', () => {
  const down = async () => new Response('', { status: 503 });
  const up = async () => new Response(JSON.stringify(body));
  const MIN = 60_000;
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const ask = (symbol: string) => fetchAlphaCandles(symbol, '1d').catch(() => null);
  const after = async (minutes: number, symbol: string) => {
    vi.advanceTimersByTime(minutes * MIN + 1000);
    await ask(symbol);
  };

  it('al tercero espera una hora', async () => {
    const fetchMock = vi.fn(down);
    vi.stubGlobal('fetch', fetchMock);
    await ask('CA:LARGO');
    await after(5, 'CA:LARGO');
    await after(5, 'CA:LARGO');
    await after(5, 'CA:LARGO');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await after(55, 'CA:LARGO');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('las llamadas que comparten descarga cuentan como un solo fallo', async () => {
    const fetchMock = vi.fn(down);
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([ask('CA:JUNTAS'), ask('CA:JUNTAS'), ask('CA:JUNTAS')]);
    await after(5, 'CA:JUNTAS');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('un éxito reinicia la cuenta', async () => {
    const fetchMock = vi.fn(down);
    vi.stubGlobal('fetch', fetchMock);
    await ask('CA:VUELVE');
    await after(5, 'CA:VUELVE');
    fetchMock.mockImplementation(up);
    await after(5, 'CA:VUELVE');
    fetchMock.mockImplementation(down);
    await after(6 * 60, 'CA:VUELVE');
    await after(5, 'CA:VUELVE');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});
