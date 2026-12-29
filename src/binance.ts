import { timeoutSignal } from './abort';
import { apiFetch, apiSocket, relayUrl } from './apiTransport';
import type { Candle } from './indicators';

export const BINANCE_REST = relayUrl('binance');

export const INTERVALS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '12h', '1d', '1w', '1M', '1y'] as const;
export type Interval = (typeof INTERVALS)[number];

export const MAX_KLINES = 1000;
export const KLINE_POLL_MS = 10_000;

/**
 * Duración de cada intervalo en ms (1w = 7 días). 1M (mes; 1m es minuto) es aproximado, 30 días:
 * sirve para situar dibujos fuera del histórico. Para cierres y huecos usa las funciones de abajo.
 */
export const INTERVAL_MS: Record<Interval, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
  '1y': 31_536_000_000,
};

/** Duración mínima de una vela (el mes más corto, 28 días): así el backfill nunca pide de menos. */
export const minIntervalMs = (interval: Interval): number => (interval === '1M' ? 28 * INTERVAL_MS['1d'] : INTERVAL_MS[interval]);

/** Instante en que cierra la vela abierta en `openTime`. Los meses se cuentan por calendario (UTC). */
export function candleCloseTime(openTime: number, interval: Interval): number {
  const d = new Date(openTime);
  if (interval === '1y') return Date.UTC(d.getUTCFullYear() + 1, 0, 1);
  if (interval !== '1M') return openTime + INTERVAL_MS[interval];
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** Fila cruda de /api/v3/klines: [openTime, open, high, low, close, volume, ...]. */
export type RawKline = [number, string, string, string, string, string, ...unknown[]];

export function parseKline(row: RawKline): Candle {
  return {
    time: row[0],
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  };
}

export function klinesUrl(symbol: string, interval: Interval, limit = MAX_KLINES, endTime?: number): string {
  const p = new URLSearchParams({
    symbol: symbol.toUpperCase(),
    interval,
    limit: String(Math.min(Math.max(limit, 1), MAX_KLINES)),
  });
  if (endTime !== undefined) p.set('endTime', String(endTime));
  return `${BINANCE_REST}/api/v3/klines?${p.toString()}`;
}

/** Descarga hasta `limit` velas que terminan en `endTime` (o las más recientes). */
export async function fetchKlines(
  symbol: string,
  interval: Interval,
  limit = MAX_KLINES,
  endTime?: number,
  signal?: AbortSignal,
): Promise<Candle[]> {
  const res = await apiFetch(klinesUrl(symbol, interval, limit, endTime), { signal: timeoutSignal(20_000, signal) });
  if (!res.ok) throw new Error(`Binance ${res.status}: ${await res.text().catch(() => '')}`);
  const rows = (await res.json()) as RawKline[];
  return rows.map(parseKline);
}

/** Pide el bloque anterior a la primera vela conocida (paginación hacia atrás). */
export function fetchOlder(
  symbol: string,
  interval: Interval,
  firstTime: number,
  limit = MAX_KLINES,
  signal?: AbortSignal,
): Promise<Candle[]> {
  return fetchKlines(symbol, interval, limit, firstTime - 1, signal);
}

/**
 * Cuántas velas pedir por REST para cubrir un hueco: la última vela conocida
 * (su cierre pudo cambiar) más todas las que se abrieron hasta `now`.
 */
export function backfillLimit(lastTime: number | undefined, now: number, intervalMs: number): number {
  if (lastTime === undefined) return MAX_KLINES;
  const n = Math.floor((now - lastTime) / intervalMs) + 1;
  return Math.min(Math.max(n, 2), MAX_KLINES);
}

export interface KlineEvent {
  candle: Candle;
  closed: boolean;
}

/** Mensaje de combined/raw stream `<symbol>@kline_<interval>`. */
export function parseKlineMessage(data: unknown): KlineEvent | null {
  const m = data as { e?: string; k?: Record<string, unknown> };
  if (!m || m.e !== 'kline' || !m.k) return null;
  const k = m.k as { t: number; o: string; h: string; l: string; c: string; v: string; x: boolean };
  return {
    candle: {
      time: k.t,
      open: Number(k.o),
      high: Number(k.h),
      low: Number(k.l),
      close: Number(k.c),
      volume: Number(k.v),
    },
    closed: k.x,
  };
}

export interface StreamHandle {
  close(): void;
}

export interface StreamOptions {
  onEvent: (e: KlineEvent) => void;
  onStatus?: (s: 'connecting' | 'open' | 'reconnecting' | 'polling' | 'closed') => void;
  /** Si no llega ningún mensaje en este tiempo, se fuerza la reconexión. */
  silenceMs?: number;
  /**
   * Se llama al abrirse una conexión tras una caída (no en la primera conexión
   * limpia). El stream solo envía la vela en curso, así que quien escucha debe
   * pedir por REST las velas perdidas durante el corte.
   */
  onReconnect?: () => void;
}

/**
 * WebSocket de kline con reconexión automática (backoff exponencial, tope 30 s)
 * y vigilancia de silencio. Binance corta cada conexión a las 24 h.
 * Si nunca llega a abrirse (servidor sin WebSocket), pasa a consultar por REST.
 */
export function openKlineStream(symbol: string, interval: Interval, opts: StreamOptions): StreamHandle {
  const silenceMs = opts.silenceMs ?? 60_000;
  const path = `ws/${symbol.toLowerCase()}@kline_${interval}`;
  let ws: WebSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  let opened = false;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let polling = false;
  let last: number | undefined;

  const poll = () => {
    if (polling || globalThis.document?.hidden) return;
    polling = true;
    const limit = last === undefined ? 2 : backfillLimit(last, Date.now(), minIntervalMs(interval));
    fetchKlines(symbol, interval, limit)
      .then((rows) => {
        if (stopped) return;
        for (const candle of rows) {
          last = candle.time;
          opts.onEvent({ candle, closed: candleCloseTime(candle.time, interval) <= Date.now() });
        }
        opts.onStatus?.('polling');
      })
      .catch(() => {
        if (!stopped) opts.onStatus?.('reconnecting');
      })
      .finally(() => {
        polling = false;
      });
  };

  const armWatchdog = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => ws?.close(), silenceMs);
  };

  const connect = () => {
    if (stopped) return;
    opts.onStatus?.(attempt === 0 ? 'connecting' : 'reconnecting');
    ws = apiSocket(path);
    ws.onopen = () => {
      if (stopped) return;
      const recovered = attempt > 0;
      opened = true;
      attempt = 0;
      opts.onStatus?.('open');
      armWatchdog();
      if (recovered) opts.onReconnect?.();
    };
    ws.onmessage = (ev) => {
      if (stopped) return;
      armWatchdog();
      try {
        const e = parseKlineMessage(JSON.parse(String(ev.data)));
        if (e) opts.onEvent(e);
      } catch {
        /* mensaje no JSON: se ignora */
      }
    };
    ws.onclose = () => {
      clearTimeout(watchdog);
      if (stopped) return;
      if (!opened && attempt >= 2) {
        // Las velas perdidas mientras se intentaba conectar.
        opts.onReconnect?.();
        poll();
        pollTimer = setInterval(poll, KLINE_POLL_MS);
        return;
      }
      const delay = Math.min(30_000, 1000 * 2 ** attempt++);
      retry = setTimeout(connect, delay);
    };
    ws.onerror = () => ws?.close();
  };

  connect();

  return {
    close() {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(watchdog);
      clearInterval(pollTimer);
      ws?.close();
      opts.onStatus?.('closed');
    },
  };
}

/** Fusiona velas por `time`: las nuevas pisan a las existentes. Resultado ordenado. */
export function mergeCandles(base: Candle[], incoming: Candle[]): Candle[] {
  const map = new Map<number, Candle>();
  for (const c of base) map.set(c.time, c);
  for (const c of incoming) map.set(c.time, c);
  return [...map.values()].sort((a, b) => a.time - b.time);
}
