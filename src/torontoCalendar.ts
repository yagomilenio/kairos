/** Sesiones de la bolsa de Toronto. Mismos festivos que «Calc.torontoHoliday» en Android. */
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

function tradingDay(time: number): boolean {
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

/** Fecha (medianoche UTC) de la última sesión abierta hace al menos 20 min, el retraso de los datos. */
export function lastSessionDay(now: number): number {
  // Restar las 9:50 deja en el día anterior todo lo previo a esa hora.
  let time = Date.parse(TORONTO.format(now - (9 * 60 + 50) * 60_000));
  while (!tradingDay(time)) time -= DAY_MS;
  return time;
}
