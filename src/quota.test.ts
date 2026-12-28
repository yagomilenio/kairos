import { describe, expect, it } from 'vitest';
import type { KV } from './drawings';
import { usTradingDay } from './marketCalendar';
import { alertIntervalMs, alertPollDue, countRequest, stockMarketOpen, usedToday } from './quota';

const at = (iso: string) => Date.parse(iso);

describe('cupo de acciones', () => {
  it('sabe cuándo abre la bolsa, con horario de invierno y de verano', () => {
    expect(stockMarketOpen('US:A', at('2026-12-23T14:29:00Z'))).toBe(false);
    expect(stockMarketOpen('US:A', at('2026-12-23T14:30:00Z'))).toBe(true);
    expect(stockMarketOpen('CA:B', at('2026-07-02T13:30:00Z'))).toBe(true);
    expect(stockMarketOpen('US:A', at('2026-12-26T15:00:00Z'))).toBe(false);
  });

  it('no consulta con la bolsa cerrada ni antes de tiempo', () => {
    const open = at('2026-12-23T15:00:00Z');
    const polled = (t: number) => ({ at: t, ok: t });
    expect(alertPollDue('US:A', undefined, 1, open)).toBe(true);
    expect(alertPollDue('US:A', polled(open - 60_000), 1, open)).toBe(false);
    expect(alertPollDue('US:A', undefined, 1, at('2026-12-23T23:00:00Z'))).toBe(false);
    expect(alertPollDue('US:A', polled(at('2026-12-23T20:58:00Z')), 1, at('2026-12-23T21:10:00Z'))).toBe(true);
  });

  it('recoge una vez el cierre pendiente aunque el equipo haya dormido', () => {
    const friday = { at: at('2026-12-24T17:00:00Z'), ok: at('2026-12-24T17:00:00Z') };
    const monday = at('2026-12-28T10:00:00Z');
    expect(alertPollDue('US:A', friday, 1, monday)).toBe(true);
    expect(alertPollDue('US:A', { ...friday, at: monday }, 1, monday + 3_600_000)).toBe(false);
  });

  it('espera en Toronto el dato retrasado 20 minutos antes de dar el cierre por recogido', () => {
    const early = at('2026-12-23T21:05:00Z');
    expect(stockMarketOpen('CA:B', early)).toBe(true);
    expect(stockMarketOpen('US:A', early)).toBe(false);
    expect(alertPollDue('CA:B', { at: early, ok: early }, 1, at('2026-12-23T21:30:00Z'))).toBe(true);
  });

  it('cierra Nueva York los festivos de 2027', () => {
    const closed: string[] = [];
    for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += 86_400_000) {
      const day = new Date(t).getUTCDay();
      if (day !== 0 && day !== 6 && !usTradingDay(t)) closed.push(new Date(t).toISOString().slice(5, 10));
    }
    expect(closed).toEqual(['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24']);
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

describe('horario de cada mercado', () => {
  const open = (symbol: string, utc: string) => stockMarketOpen(symbol, Date.parse(utc));

  it('usa la hora local de su bolsa y cierra el fin de semana', () => {
    expect(open('ES:SAN', '2026-12-29T08:00:00Z')).toBe(true);
    expect(open('ES:SAN', '2026-12-29T17:00:00Z')).toBe(false);
    expect(open('JP:7203', '2026-12-29T00:30:00Z')).toBe(true);
    expect(open('JP:7203', '2026-12-29T15:00:00Z')).toBe(false);
    expect(open('ES:SAN', '2027-01-02T10:00:00Z')).toBe(false);
  });
});
