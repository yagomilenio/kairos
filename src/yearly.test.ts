import { afterEach, describe, expect, it, vi } from 'vitest';
import { candleCloseTime, type KlineEvent, type StreamOptions } from './binance';
import { fetchCandles, intervalsFor } from './market';
import { openYearStream, toYears } from './yearly';

const month = (y: number, m: number, open: number, high: number, low: number, close: number) => ({ time: Date.UTC(y, m, 1), open, high, low, close, volume: 10 });
const raw = (c: ReturnType<typeof month>) => [c.time, `${c.open}`, `${c.high}`, `${c.low}`, `${c.close}`, `${c.volume}`];

afterEach(() => vi.unstubAllGlobals());

describe('velas de 1 año', () => {
  it('agrupa los meses por año natural', () => {
    const years = toYears([month(2025, 10, 5, 9, 4, 8), month(2025, 11, 8, 12, 7, 11), month(2026, 0, 11, 13, 2, 3)]);
    expect(years).toEqual([
      { time: Date.UTC(2025, 0, 1), open: 5, high: 12, low: 4, close: 11, volume: 20 },
      { time: Date.UTC(2026, 0, 1), open: 11, high: 13, low: 2, close: 3, volume: 10 },
    ]);
  });

  it('cierra el 1 de enero siguiente y está disponible en cripto y acciones', () => {
    expect(candleCloseTime(Date.UTC(2028, 0, 1), '1y')).toBe(Date.UTC(2029, 0, 1));
    expect(intervalsFor('BTCUSDT')).toContain('1y');
    expect(intervalsFor('US:AAPL')).toContain('1y');
  });

  it('pide meses y devuelve como mucho los años solicitados', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify([month(2025, 0, 1, 2, 1, 2), month(2026, 0, 2, 3, 2, 3)].map(raw))));
    vi.stubGlobal('fetch', fetchMock);
    const rows = await fetchCandles('BTCUSDT', '1y', 1);
    expect(rows.map((c) => c.time)).toEqual([Date.UTC(2026, 0, 1)]);
    expect(fetchMock.mock.calls[0][0]).toContain('interval=1M&limit=1000');
  });

  it('en directo no emite hasta tener los meses anteriores del año', async () => {
    let socket: { onmessage?: (e: { data: string }) => void } = {};
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor() {
          socket = this as typeof socket;
        }
        close() {}
      },
    );
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([month(2026, 0, 100, 150, 90, 120), month(2026, 1, 120, 121, 110, 115)].map(raw)))));
    const events: KlineEvent[] = [];
    const opts: StreamOptions = { onEvent: (e) => events.push(e) };
    const stream = openYearStream('BTCUSDT', opts);
    const k = { t: Date.UTC(2026, 1, 1), o: '120', h: '130', l: '110', c: '125', v: '12', x: false };
    socket.onmessage?.({ data: JSON.stringify({ e: 'kline', k }) });
    expect(events).toEqual([]);
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toEqual({ candle: { time: Date.UTC(2026, 0, 1), open: 100, high: 150, low: 90, close: 125, volume: 22 }, closed: false });
    stream.close();
  });
});
