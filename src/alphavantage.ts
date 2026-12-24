/** Toronto (TSX) con la clave gratuita de Alpha Vantage: solo cierres (diario, semanal y mensual) y 25 peticiones al día. */
import { timeoutSignal } from './abort';
import type { Interval } from './binance';
import type { Candle } from './indicators';
import { stockParts } from './stockSymbol';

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
const failures = new Map<string, { at: number; error: Error }>();
const pending = new Map<string, Promise<Candle[]>>();

export function alphaKey(): string {
  try {
    return localStorage.getItem(ALPHA_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

/** Solo Toronto, y solo si el usuario ha guardado esta clave; si no, sigue Twelve Data. */
export const usesAlpha = (symbol: string): boolean => stockParts(symbol)?.country === 'Canada' && alphaKey() !== '';

export function parseAlphaSeries(body: unknown): Candle[] {
  const b = (body ?? {}) as Record<string, unknown>;
  const name = Object.keys(b).find((k) => k.includes('Time Series'));
  if (!name) {
    if (b['Error Message']) throw new Error('Alpha Vantage no reconoce el valor o la clave');
    const notice = b.Information ?? b.Note;
    throw new Error(typeof notice === 'string' ? `Alpha Vantage: ${notice}` : 'Respuesta no válida de Alpha Vantage');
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
  if (rows.length === 0) throw new Error('Alpha Vantage no tiene datos de este valor');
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
  const res = await fetch(`https://www.alphavantage.co/query?${p.toString()}`, { signal: timeoutSignal(20_000) });
  if (!res.ok) throw new Error(`Alpha Vantage ${res.status}`);
  let rows: Candle[];
  try {
    rows = parseAlphaSeries(await res.json());
  } catch (e) {
    if (e instanceof SyntaxError) throw e;
    // el aviso de cupo puede traer la clave: no se enseña en pantalla
    throw new Error((e as Error).message.split(p.get('apikey')!).join('***'));
  }
  try {
    localStorage.setItem(id, JSON.stringify({ at: Date.now(), rows }));
  } catch {
    // sin caché persistente solo se gasta más cupo
  }
  return rows;
}

export async function fetchAlphaCandles(symbol: string, interval: Interval, limit = 1000): Promise<Candle[]> {
  const parts = stockParts(symbol);
  const fn = SERIES[interval];
  if (!parts || !fn) throw new Error(`Alpha Vantage no ofrece velas de ${interval} para ${symbol}`);
  const id = `kairos:alphavantage:cache:${parts.ticker}:${interval}`;
  const hit = readCache(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows.slice(-limit);
  const failKey = `${alphaKey()}|${id}`;
  const failure = failures.get(failKey);
  if (failure && Date.now() - failure.at < ERROR_TTL_MS) {
    if (hit) return hit.rows.slice(-limit);
    throw failure.error;
  }
  let job = pending.get(id);
  if (!job) {
    job = request(id, fn, parts.ticker).finally(() => pending.delete(id));
    pending.set(id, job);
  }
  try {
    return (await job).slice(-limit);
  } catch (e) {
    // sin red no se ha gastado cupo: se puede reintentar enseguida
    if (!(e instanceof TypeError)) failures.set(failKey, { at: Date.now(), error: e as Error });
    // mejor un cierre antiguo que nada
    if (hit) return hit.rows.slice(-limit);
    throw e;
  }
}
