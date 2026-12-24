/**
 * Cupo diario gratuito de Twelve Data (800 consultas, se restaura a las 00:00 UTC).
 * Solo cuenta lo que pide esta app en este dispositivo: el widget lleva su propio consumo.
 */
import type { KV } from './drawings';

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
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Sesión regular de Nueva York y Toronto (mismo horario). No conoce festivos. */
export function stockMarketOpen(now: number): boolean {
  const p = Object.fromEntries(NEW_YORK.formatToParts(now).map((x) => [x.type, x.value]));
  const minute = Number(p.hour) * 60 + Number(p.minute);
  // Un minuto más al final para recoger el cierre.
  return p.weekday !== 'Sat' && p.weekday !== 'Sun' && minute >= 570 && minute <= 961;
}

/** Espera entre rondas: nunca menos de 5 min y lo bastante larga para no pasar del presupuesto en una sesión. */
export function alertIntervalMs(stocks: number): number {
  return Math.max(5, Math.ceil((SESSION_MIN * stocks) / ALERT_BUDGET)) * 60_000;
}

export function alertPollDue(stocks: number, last: number, now: number): boolean {
  // Si la ronda anterior fue en sesión, se hace una más para recoger el cierre.
  return stocks > 0 && (stockMarketOpen(now) || stockMarketOpen(last)) && now - last >= alertIntervalMs(stocks);
}
