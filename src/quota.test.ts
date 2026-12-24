import { describe, expect, it } from 'vitest';
import type { KV } from './drawings';
import { alertIntervalMs, alertPollDue, countRequest, stockMarketOpen, usedToday } from './quota';

const at = (iso: string) => Date.parse(iso);

describe('cupo de acciones', () => {
  it('sabe cuándo abre la bolsa, con horario de invierno y de verano', () => {
    expect(stockMarketOpen(at('2026-12-23T14:29:00Z'))).toBe(false);
    expect(stockMarketOpen(at('2026-12-23T14:30:00Z'))).toBe(true);
    expect(stockMarketOpen(at('2026-07-01T13:30:00Z'))).toBe(true);
    expect(stockMarketOpen(at('2026-12-26T15:00:00Z'))).toBe(false);
  });

  it('no consulta con la bolsa cerrada ni antes de tiempo', () => {
    const open = at('2026-12-23T15:00:00Z');
    expect(alertPollDue(1, 0, open)).toBe(true);
    expect(alertPollDue(1, open - 60_000, open)).toBe(false);
    expect(alertPollDue(1, 0, at('2026-12-23T23:00:00Z'))).toBe(false);
    expect(alertPollDue(0, 0, open)).toBe(false);
    expect(alertPollDue(1, at('2026-12-23T20:58:00Z'), at('2026-12-23T21:10:00Z'))).toBe(true);
  });

  it('una sesión entera no pasa de 500 consultas', () => {
    for (const n of [1, 3, 7, 20, 60]) {
      expect(Math.ceil((390 * 60_000) / alertIntervalMs(n)) * n).toBeLessThanOrEqual(500 + n);
    }
  });

  it('cuenta por día UTC', () => {
    const data = new Map<string, string>();
    const store: KV = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
    countRequest(store, at('2026-12-23T23:59:00Z'));
    countRequest(store, at('2026-12-23T23:59:30Z'));
    expect(usedToday(store, at('2026-12-23T23:59:59Z'))).toBe(2);
    expect(usedToday(store, at('2026-12-24T00:00:00Z'))).toBe(0);
  });
});
