/**
 * Cupo diario gratuito de Twelve Data (800 consultas, se restaura a las 00:00 UTC).
 * Solo cuenta lo que pide esta app en este dispositivo: el widget lleva su propio consumo.
 */
import type { KV } from './drawings';
import { torontoTradingDay, usTradingDay } from './marketCalendar';
import { HOURS } from './marketHours';
import { SPARCERO_VENUES } from './stockSymbol';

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

/** Plazo para repetir una ronda de cierre fallida: acotado para no gastar el cupo con un precio que no llega. */
const CLOSE_RETRY_MS = 20 * 60_000;

const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Sesión de la bolsa del símbolo. El dato de Toronto (EODHD) llega con 20 min de retraso. */
function session(symbol: string): { zone: string; open: number; close: number; trades: (date: number) => boolean } {
  const prefix = symbol.slice(0, symbol.indexOf(':'));
  const venue = Object.hasOwn(SPARCERO_VENUES, prefix) ? SPARCERO_VENUES[prefix] : undefined;
  const hours = HOURS[venue ?? prefix];
  if (hours) {
    // Arabia Saudí abre de domingo a jueves; el resto, de lunes a viernes.
    const closed = prefix === 'SA' ? [5, 6] : [0, 6];
    const weekday = (date: number) => !closed.includes(new Date(date).getUTCDay());
    // Sparcero llega con 15 min de retraso: se sigue consultando hasta que entra el cierre
    return { zone: hours[0], open: minutes(hours[1]), close: minutes(hours[2]) + (venue ? 20 : 0), trades: weekday };
  }
  const toronto = prefix === 'CA';
  return { zone: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60 + (toronto ? 20 : 0), trades: toronto ? torontoTradingDay : usTradingDay };
}

const formats = new Map<string, Intl.DateTimeFormat>();

/** Fecha (medianoche UTC) y minuto del día en una zona horaria. */
function localTime(zone: string, now: number): { date: number; minute: number } {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formats.set(zone, format);
  }
  const p = Object.fromEntries(format.formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return { date: Date.UTC(p.year, p.month - 1, p.day), minute: p.hour * 60 + p.minute };
}

/** Sesión regular de la bolsa del símbolo. */
export function stockMarketOpen(symbol: string, now: number): boolean {
  const { zone, open, close, trades } = session(symbol);
  const { date, minute } = localTime(zone, now);
  // Un minuto más al final para recoger el cierre.
  return trades(date) && minute >= open && minute <= close + 1;
}

/** Hora del último cierre de la bolsa del símbolo. */
function lastClose(symbol: string, now: number): number {
  const { zone, close, trades } = session(symbol);
  for (let time = now; ; time -= 86_400_000) {
    const { date, minute } = localTime(zone, time);
    const at = time - (time % 60_000) - (minute - close) * 60_000;
    if (at <= now && trades(date)) return at;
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
