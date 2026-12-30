/** Sesiones de Nueva York y Toronto. Mismos festivos que «Calc.usHoliday» y «Calc.torontoHoliday» en Android. */
const DAY_MS = 86_400_000;

const TORONTO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' });

function goodFriday(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const d = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(d / 4) - h - (d % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1) - 2 * DAY_MS;
}

/** Festivo de fecha fija en EE. UU.: en sábado pasa al viernes y en domingo al lunes. */
const observed = (date: number, day: number, holiday: number): boolean =>
  date === holiday || (date === holiday - 1 && day === 5) || (date === holiday + 1 && day === 1);

/** Si hay sesión en Nueva York ese día (medianoche UTC). No tiene en cuenta los cierres anticipados. */
export function usTradingDay(time: number): boolean {
  const d = new Date(time);
  const month = d.getUTCMonth() + 1;
  const date = d.getUTCDate();
  const day = d.getUTCDay();
  const monday = day === 1;
  const week = Math.floor((date - 1) / 7) + 1;
  const holiday =
    (month === 1 && (date === 1 || (monday && (date === 2 || week === 3)))) ||
    (month === 2 && monday && week === 3) ||
    time === goodFriday(d.getUTCFullYear()) ||
    (month === 5 && monday && date >= 25) ||
    (month === 6 && observed(date, day, 19)) ||
    (month === 7 && observed(date, day, 4)) ||
    (month === 9 && monday && week === 1) ||
    (month === 11 && day === 4 && week === 4) ||
    (month === 12 && observed(date, day, 25));
  return day !== 0 && day !== 6 && !holiday;
}

/** Si hay sesión en Toronto ese día (medianoche UTC). */
export function torontoTradingDay(time: number): boolean {
  const d = new Date(time);
  const month = d.getUTCMonth() + 1;
  const date = d.getUTCDate();
  const day = d.getUTCDay();
  const monday = day === 1;
  const week = Math.floor((date - 1) / 7) + 1;
  const holiday =
    (month === 1 && (date === 1 || (monday && date <= 3))) ||
    (month === 2 && monday && week === 3) ||
    time === goodFriday(d.getUTCFullYear()) ||
    (month === 5 && monday && date >= 18 && date <= 24) ||
    (month === 7 && (date === 1 || (monday && date <= 3))) ||
    ((month === 8 || month === 9) && monday && week === 1) ||
    (month === 10 && monday && week === 2) ||
    (month === 12 && (date === 25 || date === 26 || ((date === 27 || date === 28) && (monday || day === 2))));
  return day !== 0 && day !== 6 && !holiday;
}

const AUCKLAND = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Matariki no sigue una regla de calendario: fechas fijadas por ley. Pasado 2032 hay que añadir más. */
const MATARIKI = new Set(['2025-06-20', '2026-07-10', '2027-06-25', '2028-07-14', '2029-07-06', '2030-06-21', '2031-07-11', '2032-07-02']);

/** Si hay sesión en la bolsa de Nueva Zelanda ese día (medianoche UTC). */
export function nzxTradingDay(time: number): boolean {
  const d = new Date(time);
  const month = d.getUTCMonth() + 1;
  const date = d.getUTCDate();
  const day = d.getUTCDay();
  const monday = day === 1;
  const early = monday || day === 2;
  const week = Math.floor((date - 1) / 7) + 1;
  const friday = goodFriday(d.getUTCFullYear());
  const holiday =
    (month === 1 && (date === 1 || date === 2 || ((date === 3 || date === 4) && early))) ||
    (month === 2 && (date === 6 || (monday && (date === 7 || date === 8)))) ||
    time === friday ||
    time === friday + 3 * DAY_MS ||
    (month === 4 && (date === 25 || (monday && (date === 26 || date === 27)))) ||
    (month === 6 && monday && week === 1) ||
    MATARIKI.has(d.toISOString().slice(0, 10)) ||
    (month === 10 && monday && week === 4) ||
    (month === 12 && (date === 25 || date === 26 || ((date === 27 || date === 28) && early)));
  return day !== 0 && day !== 6 && !holiday;
}

/** Fecha (medianoche UTC) de la última sesión de Nueva Zelanda ya cerrada: cuenta desde las 18:00 de Auckland. */
export function lastNzxSessionDay(now: number): number {
  let time = Date.parse(AUCKLAND.format(now - 18 * 3_600_000));
  while (!nzxTradingDay(time)) time -= DAY_MS;
  return time;
}

/** Fecha en Toronto (medianoche UTC) de un instante. */
export const torontoDay = (time: number): number => Date.parse(TORONTO.format(time));

/** Fecha (medianoche UTC) de la última sesión abierta hace al menos 20 min, el retraso de los datos. */
export function lastSessionDay(now: number): number {
  // Restar las 9:50 deja en el día anterior todo lo previo a esa hora.
  let time = Date.parse(TORONTO.format(now - (9 * 60 + 50) * 60_000));
  while (!torontoTradingDay(time)) time -= DAY_MS;
  return time;
}
