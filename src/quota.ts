/**
 * Cupo diario gratuito de Twelve Data (800 consultas, se restaura a las 00:00 UTC).
 * Solo cuenta lo que pide esta app en este dispositivo: el widget lleva su propio consumo.
 */
import type { KV } from './drawings';
import { torontoTradingDay, usTradingDay } from './marketCalendar';

export const DAILY_QUOTA = 800;
export const WARN_AT = 640;
/** Parte del cupo reservada a las alertas; el resto queda para gráficas y favoritos. */
const ALERT_BUDGET = 500;
const SESSION_MIN = 390;
const KEY = 'kairos:stockUsage';

const day = (now: number) => Math.floor(now / 86_400_000);

export function usedToday(store: KV, now: number): number {
  try {
    const v = JSON.parse(store.getItem(KEY) ?? 'null') as { day?: number; n?: number } | null;
    return v && v.day === day(now) && typeof v.n === 'number' ? v.n : 0;
  } catch {
    return 0;
  }
}

export function countRequest(store: KV, now: number): void {
  try {
    store.setItem(KEY, JSON.stringify({ day: day(now), n: usedToday(store, now) + 1 }));
  } catch {
    // Sin almacenamiento no hay contador; el límite real lo sigue aplicando Twelve Data.
  }
}

const NEW_YORK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const OPEN_MIN = 9 * 60 + 30;
const CLOSE_MIN = 16 * 60;
/** Minuto del cierre; el dato de Toronto (EODHD) llega con 20 min de retraso. */
const closeMin = (symbol: string): number => CLOSE_MIN + (symbol.startsWith('CA:') ? 20 : 0);
/** Plazo para repetir una ronda de cierre fallida: acotado para no gastar el cupo con un precio que no llega. */
const CLOSE_RETRY_MS = 20 * 60_000;

/** Fecha (medianoche UTC) y minuto del día en Nueva York, que comparte horario con Toronto. */
function newYork(now: number): { date: number; minute: number } {
  const p = Object.fromEntries(NEW_YORK.formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return { date: Date.UTC(p.year, p.month - 1, p.day), minute: p.hour * 60 + p.minute };
}

const tradingDay = (symbol: string, date: number): boolean => (symbol.startsWith('CA:') ? torontoTradingDay(date) : usTradingDay(date));

/** Sesión regular de la bolsa del símbolo. */
export function stockMarketOpen(symbol: string, now: number): boolean {
  const { date, minute } = newYork(now);
  // Un minuto más al final para recoger el cierre.
  return tradingDay(symbol, date) && minute >= OPEN_MIN && minute <= closeMin(symbol) + 1;
}

/** Hora del último cierre de la bolsa del símbolo. */
function lastClose(symbol: string, now: number): number {
  for (let time = now; ; time -= 86_400_000) {
    const { date, minute } = newYork(time);
    const close = time - (time % 60_000) - (minute - closeMin(symbol)) * 60_000;
    if (close <= now && tradingDay(symbol, date)) return close;
  }
}

/** Espera entre rondas: nunca menos de 5 min y lo bastante larga para no pasar del presupuesto en una sesión. */
export function alertIntervalMs(stocks: number): number {
  return Math.max(5, Math.ceil((SESSION_MIN * stocks) / ALERT_BUDGET)) * 60_000;
}

/** Último intento y última consulta con precio de una acción. */
export interface Poll {
  at: number;
  ok: number;
  /** La última respuesta salió de la caché sin el cierre. */
  pending?: boolean;
}

export const POLLS_KEY = 'kairos:alertPolls';

/** Con otra clave no vale la espera. Se conserva la entrada: sin ella no se recogería el cierre. */
export function resetAlertPolls(store: KV): void {
  try {
    const polls = JSON.parse(store.getItem(POLLS_KEY) ?? '{}') as Record<string, Poll>;
    // «ok» también: un precio de la caché tras un rechazo no es el cierre
    for (const poll of Object.values(polls)) {
      poll.at = 0;
      poll.ok = 0;
    }
    store.setItem(POLLS_KEY, JSON.stringify(polls));
  } catch {
    // Sin almacenamiento no hay esperas guardadas.
  }
}

export function alertPollDue(symbol: string, poll: Poll | undefined, stocks: number, now: number): boolean {
  if (poll && poll.at <= now && now - poll.at < alertIntervalMs(stocks)) return false;
  if (stockMarketOpen(symbol, now)) return true;
  // Con la bolsa cerrada solo falta recoger el cierre de una acción que ya se vigilaba.
  if (!poll) return false;
  const close = lastClose(symbol, now);
  return poll.ok < close && (poll.pending || poll.at < close || now - close <= CLOSE_RETRY_MS);
}
