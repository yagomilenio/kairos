import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLimit, limitKind, limitMessage, limitVisible, RateLimitError, resetAt, setLimit, setReserve, withLimit } from './rateLimit';
import { fetchStockCandles } from './twelvedata';

const NOW = Date.UTC(2026, 11, 22, 10, 0, 30);
const minute = { status: 'error', code: 429, message: 'You have run out of API credits for the current minute.' };
const day = { status: 'error', code: 429, message: 'You have run out of API credits for the day.' };
const ok = { status: 'ok', values: [{ datetime: '2026-12-21', open: '1', high: '2', low: '1', close: '2' }] };

function stubFetch(...bodies: object[]) {
  const fn = vi.fn(async () => ({ status: 200, json: async () => (bodies.length > 1 ? bodies.shift() : bodies[0]) }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

const load = (signal?: AbortSignal, key = 'k') => fetchStockCandles('US:AAPL', '1d', key, 10, undefined, signal);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  setLimit(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('límite de consultas', () => {
  it('distingue el diario del de minuto y calcula cada reinicio', () => {
    expect(limitKind(day.message)).toBe('day');
    expect(limitKind(minute.message)).toBe('minute');
    expect(limitKind(undefined)).toBe('minute');
    expect(resetAt('minute', NOW)).toBe(Date.UTC(2026, 11, 22, 10, 1, 2));
    expect(resetAt('day', NOW)).toBe(Date.UTC(2026, 11, 23, 0, 0, 2));
  });

  it('redacta los mensajes sin nombrar al proveedor', () => {
    expect(limitMessage({ kind: 'minute', until: NOW + 31_500, key: 'k' }, NOW)).toBe(
      'Demasiadas consultas seguidas. Reintentando en 32 s',
    );
    expect(limitMessage({ kind: 'day', until: NOW, key: 'k' }, NOW)).toBe(
      'Has alcanzado el límite de hoy. Vuelve a intentarlo mañana',
    );
  });

  it('reintenta solo al empezar el minuto siguiente', async () => {
    const fetch = stubFetch(minute, ok);
    const result = load();
    await vi.advanceTimersByTimeAsync(31_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(getLimit()?.kind).toBe('minute');
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(getLimit()).toBeNull();
  });

  it('con varias gráficas solo reintenta una; las demás esperan su turno', async () => {
    const fetch = stubFetch(minute, ok);
    const all = Promise.all([load(), load(), load()]);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await all;
    expect(fetch).toHaveBeenCalledTimes(4); // el 429, su reintento y las otras dos
  });

  it('no reintenta el límite diario, ni las demás gráficas consultan, hasta las 00:00 UTC', async () => {
    const fetch = stubFetch(day);
    await expect(load()).rejects.toThrow(RateLimitError);
    await expect(load()).rejects.toThrow('límite de hoy');
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.UTC(2026, 11, 23, 0, 0, 3));
    stubFetch(ok);
    await expect(load()).resolves.toHaveLength(1);
  });

  it('otra clave no hereda el bloqueo', async () => {
    stubFetch(day, ok);
    await expect(load()).rejects.toThrow(RateLimitError);
    await expect(load(undefined, 'otra')).resolves.toHaveLength(1);
  });

  it('cancelar libera la espera y no gasta el reintento', async () => {
    const fetch = stubFetch(minute, ok);
    const ac = new AbortController();
    const first = expect(load(ac.signal)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(0);
    ac.abort();
    await first;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('un fallo no bloquea la cola', async () => {
    await expect(
      withLimit('k', async () => {
        throw new Error('sin red');
      }),
    ).rejects.toThrow('sin red');
    stubFetch(ok);
    await expect(load()).resolves.toHaveLength(1);
  });
});

describe('limitVisible', () => {
  const limit = { kind: 'minute' as const, until: 1000, key: 'a' };
  it('oculta el aviso vencido o de otra clave', () => {
    expect(limitVisible(limit, 'a', 999)).toBe(true);
    expect(limitVisible(limit, 'a', 1000)).toBe(false);
    expect(limitVisible(limit, 'b', 999)).toBe(false);
  });
});

describe('reserva para los widgets', () => {
  it('no consulta si lo que queda está reservado y vuelve a hacerlo al liberarse', async () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
    const request = vi.fn(async () => ({ value: 1 }));
    setReserve(async () => 800);
    await expect(withLimit('k', request)).rejects.toThrow('widgets');
    expect(request).not.toHaveBeenCalled();
    setReserve(async () => 100);
    await expect(withLimit('k', request)).resolves.toBe(1);
    setReserve(null);
    vi.unstubAllGlobals();
  });
});
