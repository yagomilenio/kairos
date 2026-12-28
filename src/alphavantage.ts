import { tr } from './i18n';
/** Toronto (TSX) con la clave gratuita de Alpha Vantage: solo cierres (diario, semanal y mensual) y 25 peticiones al día. */
import { Capacitor } from '@capacitor/core';
import { getKey } from './keys';
import { widgetBridge } from './widgetBridge';
import { timeoutSignal } from './abort';
import { apiFetch, relayUrl } from './apiTransport';
import type { Interval } from './binance';
import type { Candle } from './indicators';
import { stockParts } from './stockSymbol';
import { lastSessionDay } from './marketCalendar';

export const ALPHA_KEY_STORAGE = 'kairos:alphavantage:key';
export const ALPHA_INTERVALS: readonly Interval[] = ['1d', '1w', '1M', '1y'];

const SERIES: Partial<Record<Interval, string>> = {
  '1d': 'TIME_SERIES_DAILY',
  '1w': 'TIME_SERIES_WEEKLY',
  '1M': 'TIME_SERIES_MONTHLY',
};

const TTL_MS = 6 * 3_600_000;
/** Tras un error no se vuelve a preguntar enseguida: cada intento gasta cupo. */
const ERROR_TTL_MS = 3_600_000;
/** Una ráfaga o un timeout se pasan pronto: no dejan la gráfica bloqueada una hora. */
const SHORT_TTL_MS = 5 * 60_000;
/** Al tercer fallo pasajero seguido ya no es un bache: se deja de gastar cupo cada poco. */
const MAX_FAILURES = 3;
const failures = new Map<string, { until: number; error: Error; count: number }>();

export class TransientError extends Error {}

/** Los avisos de cupo llegan en inglés. El de ráfaga también menciona el cupo diario: se mira antes. */
function noticeError(notice: string): Error {
  if (/spreading out|per second|per minute/i.test(notice)) {
    return new TransientError(tr('Demasiadas consultas seguidas a Alpha Vantage. Se reintentará en unos minutos', 'Too many Alpha Vantage requests in a row. It will retry in a few minutes'));
  }
  if (/per day|daily/i.test(notice)) return new Error(tr('Has agotado las consultas de hoy de Alpha Vantage. Vuelve a intentarlo mañana', 'You have used up today\'s Alpha Vantage requests. Try again tomorrow'));
  return new Error(`Alpha Vantage: ${notice}`);
}
const pending = new Map<string, Promise<Candle[]>>();
/** Última descarga buena, por si no se pudo guardar en localStorage. */
const fetched = new Map<string, { at: number; rows: Candle[] }>();

const cacheId = (ticker: string, interval: Interval): string => `kairos:alphavantage:cache:${ticker}:${interval}`;

/**
 * ¿Los cierres de este valor vienen de una descarga caducada o son de una sesión anterior? Se siguen enseñando,
 * pero no valen para disparar alertas. Fuera de Alpha Vantage siempre es false.
 */
export function alphaStale(symbol: string, interval: Interval, now = Date.now()): boolean {
  const parts = stockParts(symbol);
  if (!parts || !usesAlpha(symbol)) return false;
  // Las velas anuales salen de las mensuales.
  const id = cacheId(parts.ticker, interval === '1y' ? '1M' : interval);
  const memory = fetched.get(id);
  const stored = readCache(id);
  const hit = (memory?.at ?? 0) > (stored?.at ?? 0) ? memory : stored;
  // Las filas guardadas conservan la fecha del último día de sesión, también las semanales y mensuales.
  return !hit || now - hit.at >= TTL_MS || (hit.rows.at(-1)?.time ?? 0) < lastSessionDay(now);
}

export function alphaKey(): string {
  return getKey(ALPHA_KEY_STORAGE);
}

/** Solo Toronto, y solo si el usuario ha guardado esta clave; si no, sigue Twelve Data. */
export const usesAlpha = (symbol: string): boolean => stockParts(symbol)?.country === 'Canada' && alphaKey() !== '';

export function parseAlphaSeries(body: unknown): Candle[] {
  const b = (body ?? {}) as Record<string, unknown>;
  const name = Object.keys(b).find((k) => k.includes('Time Series'));
  if (!name) {
    if (b['Error Message']) throw new Error(tr('Alpha Vantage no reconoce el valor o la clave', 'Alpha Vantage does not recognise the symbol or the key'));
    const notice = b.Information ?? b.Note;
    throw typeof notice === 'string' ? noticeError(notice) : new Error(tr('Respuesta no válida de Alpha Vantage', 'Invalid response from Alpha Vantage'));
  }
  const rows = Object.entries(b[name] as Record<string, Record<string, string>>)
    .map(([date, v]) => ({
      time: Date.parse(`${date}T00:00:00Z`),
      open: Number(v['1. open']),
      high: Number(v['2. high']),
      low: Number(v['3. low']),
      close: Number(v['4. close']),
      volume: Number(v['5. volume'] ?? 0),
    }))
    .sort((a, z) => a.time - z.time);
  // una serie vacía no se guarda en caché como si fuera buena
  if (rows.length === 0) throw new Error(tr('Alpha Vantage no tiene datos de este valor', 'Alpha Vantage has no data for this symbol'));
  return rows;
}

function readCache(id: string): { at: number; rows: Candle[] } | null {
  try {
    return JSON.parse(localStorage.getItem(id) ?? 'null');
  } catch {
    return null;
  }
}

async function request(id: string, fn: string, ticker: string): Promise<Candle[]> {
  // Toronto es «.TRT», y las clases van con guion: BBD.B → BBD-B.TRT.
  const p = new URLSearchParams({ function: fn, symbol: `${ticker.replace(/\./g, '-')}.TRT`, apikey: alphaKey() });
  const res = await apiFetch(`${relayUrl('alphavantage')}/query?${p.toString()}`, { signal: timeoutSignal(20_000) });
  if (!res.ok) throw new (res.status >= 500 ? TransientError : Error)(`Alpha Vantage ${res.status}`);
  let rows: Candle[];
  try {
    rows = parseAlphaSeries(await res.json());
  } catch (e) {
    // el aviso puede traer la clave: no se enseña en pantalla (se conserva la clase del error)
    if (e instanceof Error && !(e instanceof SyntaxError)) e.message = e.message.split(p.get('apikey')!).join('***');
    throw e;
  }
  return remember(id, Date.now(), rows);
}

function remember(id: string, at: number, rows: Candle[]): Candle[] {
  fetched.set(id, { at, rows });
  try {
    localStorage.setItem(id, JSON.stringify({ at, rows }));
  } catch {
    // sin caché persistente solo se gasta más cupo
  }
  return rows;
}

/** En Android la diaria sale de Alpha.java, que la comparte con el widget y las alertas y lleva sus reintentos. */
async function requestNative(id: string, ticker: string): Promise<Candle[]> {
  const { body, at } = await widgetBridge.alphaDaily({ ticker }).catch((e: Error & { code?: string }) => {
    throw e.code === 'temporary' ? new TransientError(e.message) : e;
  });
  return remember(id, at, parseAlphaSeries(JSON.parse(body)));
}

/**
 * Alpha Vantage fecha la semana y el mes con su último día de sesión, que cambia mientras el periodo
 * sigue abierto: se pasan a su inicio (lunes o día 1, UTC) para que cada periodo sea una sola vela.
 */
export function periodStart(time: number, interval: Interval): number {
  const d = new Date(time);
  if (interval === '1w') return time - ((d.getUTCDay() + 6) % 7) * 86_400_000;
  if (interval === '1M') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  return time;
}

export async function fetchAlphaCandles(symbol: string, interval: Interval, limit = 1000): Promise<Candle[]> {
  const rows = await fetchSeries(symbol, interval, limit);
  return rows.map((c) => ({ ...c, time: periodStart(c.time, interval) }));
}

function noteFailure(failKey: string, error: Error): void {
  // sin red no se ha gastado cupo: se puede reintentar enseguida
  if (error instanceof TypeError) return;
  const transient = error instanceof TransientError || error.name === 'TimeoutError';
  const count = (failures.get(failKey)?.count ?? 0) + (transient ? 1 : 0);
  const wait = transient && count < MAX_FAILURES ? SHORT_TTL_MS : ERROR_TTL_MS;
  failures.set(failKey, { until: Date.now() + wait, error, count });
}

async function fetchSeries(symbol: string, interval: Interval, limit: number): Promise<Candle[]> {
  const parts = stockParts(symbol);
  const fn = SERIES[interval];
  if (!parts || !fn) throw new Error(tr(`Alpha Vantage no ofrece velas de ${interval} para ${symbol}`, `Alpha Vantage has no ${interval} candles for ${symbol}`));
  const id = cacheId(parts.ticker, interval);
  const hit = readCache(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows.slice(-limit);
  const native = interval === '1d' && Capacitor.getPlatform() === 'android';
  const failKey = `${alphaKey()}|${id}`;
  const failure = failures.get(failKey);
  if (failure && Date.now() < failure.until) {
    if (hit) return hit.rows.slice(-limit);
    throw failure.error;
  }
  let job = pending.get(id);
  if (!job) {
    // el fallo se anota aquí, una vez por descarga, aunque la esperen varias llamadas
    job = (native ? requestNative(id, parts.ticker) : request(id, fn, parts.ticker))
      .then(
        (rows) => {
          failures.delete(failKey);
          return rows;
        },
        (e: unknown) => {
          if (!native) noteFailure(failKey, e as Error);
          throw e;
        },
      )
      .finally(() => pending.delete(id));
    pending.set(id, job);
  }
  try {
    return (await job).slice(-limit);
  } catch (e) {
    // mejor un cierre antiguo que nada
    if (hit) return hit.rows.slice(-limit);
    throw e;
  }
}
