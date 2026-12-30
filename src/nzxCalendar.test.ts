import { describe, expect, it } from 'vitest';
import { lastNzxSessionDay, nzxTradingDay } from './marketCalendar';

const day = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

describe('calendario de la NZX', () => {
  it('cierra en los festivos de Nueva Zelanda, también los trasladados', () => {
    for (const iso of ['2026-01-02', '2026-02-06', '2026-04-03', '2026-04-06', '2026-04-27', '2026-06-01', '2026-07-10', '2026-10-26', '2026-12-25', '2026-12-28', '2027-01-04', '2027-02-08'])
      expect(nzxTradingDay(day(iso)), iso).toBe(false);
  });

  it('abre en días que solo son festivos en otros mercados', () => {
    for (const iso of ['2026-07-01', '2026-09-07', '2026-11-26', '2026-12-30']) expect(nzxTradingDay(day(iso)), iso).toBe(true);
  });

  it('no cuenta la sesión de hoy hasta las 18:00 de Auckland', () => {
    // 30 de diciembre en Auckland es UTC+13.
    expect(lastNzxSessionDay(Date.parse('2026-12-30T04:00:00Z'))).toBe(day('2026-12-29'));
    expect(lastNzxSessionDay(Date.parse('2026-12-30T06:00:00Z'))).toBe(day('2026-12-30'));
  });
});
