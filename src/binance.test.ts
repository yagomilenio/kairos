import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backfillLimit,
  klinesUrl,
  MAX_KLINES,
  mergeCandles,
  openKlineStream,
  parseKline,
  parseKlineMessage,
  type RawKline,
} from './binance';

describe('klinesUrl', () => {
  it('pone símbolo en mayúsculas y limita a 1000', () => {
    const u = new URL(klinesUrl('btcusdt', '1h', 5000));
    expect(u.searchParams.get('symbol')).toBe('BTCUSDT');
    expect(u.searchParams.get('limit')).toBe('1000');
    expect(u.searchParams.get('endTime')).toBeNull();
  });
  it('incluye endTime cuando se pagina hacia atrás', () => {
    const u = new URL(klinesUrl('ETHUSDT', '1d', 500, 1234));
    expect(u.searchParams.get('endTime')).toBe('1234');
    expect(u.searchParams.get('interval')).toBe('1d');
  });
});

describe('parseKline', () => {
  it('convierte strings a números', () => {
    const row: RawKline = [1000, '1.5', '2', '1', '1.8', '10.25', 1999, '0'];
    expect(parseKline(row)).toEqual({ time: 1000, open: 1.5, high: 2, low: 1, close: 1.8, volume: 10.25 });
  });
});

describe('parseKlineMessage', () => {
  it('lee un evento kline y su flag de cierre', () => {
    const e = parseKlineMessage({
      e: 'kline',
      k: { t: 5000, o: '1', h: '3', l: '0.5', c: '2', v: '7', x: true },
    });
    expect(e).toEqual({ candle: { time: 5000, open: 1, high: 3, low: 0.5, close: 2, volume: 7 }, closed: true });
  });
  it('ignora mensajes que no son kline', () => {
    expect(parseKlineMessage({ result: null, id: 1 })).toBeNull();
    expect(parseKlineMessage(null)).toBeNull();
  });
});

describe('mergeCandles', () => {
  const c = (time: number, close: number) => ({ time, open: close, high: close, low: close, close, volume: 1 });
  it('ordena, deduplica y deja ganar a la vela nueva', () => {
    const r = mergeCandles([c(2, 20), c(3, 30)], [c(1, 10), c(3, 33)]);
    expect(r.map((x) => x.time)).toEqual([1, 2, 3]);
    expect(r[2].close).toBe(33);
  });
});

describe('backfillLimit', () => {
  const H = 3_600_000;
  it('sin vela conocida pide el máximo', () => {
    expect(backfillLimit(undefined, 1000, 60_000)).toBe(MAX_KLINES);
  });
  it('cubre la última vela conocida y todas las que se abrieron desde entonces', () => {
    expect(backfillLimit(0, 3 * H + 10, H)).toBe(4);
  });
  it('pide al menos 2 velas aunque no haya pasado una entera', () => {
    expect(backfillLimit(0, 10, H)).toBe(2);
    expect(backfillLimit(1000, 0, H)).toBe(2); // reloj local atrasado
  });
  it('no supera el máximo de la API', () => {
    expect(backfillLimit(0, 5000 * 60_000, 60_000)).toBe(MAX_KLINES);
  });
});

class FakeWS {
  static instances: FakeWS[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeWS.instances.push(this);
  }
  close() {}
}

function socket(i: number): FakeWS {
  const w = FakeWS.instances[i];
  if (!w) throw new Error(`no hay socket ${i}`);
  return w;
}

const klineMsg = (t: number) =>
  JSON.stringify({ e: 'kline', k: { t, o: '1', h: '1', l: '1', c: '1', v: '1', x: false } });

describe('openKlineStream', () => {
  beforeEach(() => {
    FakeWS.instances = [];
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeWS);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('avisa con onReconnect al volver tras una caída, no en la primera conexión', () => {
    const onReconnect = vi.fn();
    openKlineStream('BTCUSDT', '1h', { onEvent: vi.fn(), onReconnect });
    socket(0).onopen?.();
    expect(onReconnect).not.toHaveBeenCalled();

    socket(0).onclose?.();
    vi.advanceTimersByTime(1000);
    expect(FakeWS.instances).toHaveLength(2);
    socket(1).onopen?.();
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('consulta por REST si el WebSocket nunca llega a abrirse', async () => {
    const request = vi.fn(async () => Response.json([[1, '1', '1', '1', '1', '1']]));
    vi.stubGlobal('fetch', request);
    const onEvent = vi.fn();
    const onStatus = vi.fn();
    const h = openKlineStream('BTCUSDT', '1h', { onEvent, onStatus });
    socket(0).onclose?.();
    vi.advanceTimersByTime(1000);
    socket(1).onclose?.();
    vi.advanceTimersByTime(2000);
    socket(2).onclose?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith('polling');

    await vi.advanceTimersByTimeAsync(10_000);
    expect(request).toHaveBeenCalledTimes(2);
    h.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledTimes(2);
    expect(FakeWS.instances).toHaveLength(3);
  });

  it('no reconecta ni avisa tras close() a propósito', () => {
    const onReconnect = vi.fn();
    const h = openKlineStream('BTCUSDT', '1h', { onEvent: vi.fn(), onReconnect });
    socket(0).onopen?.();
    h.close();
    socket(0).onclose?.();
    vi.advanceTimersByTime(60_000);
    expect(FakeWS.instances).toHaveLength(1);
    expect(onReconnect).not.toHaveBeenCalled();
  });

  it('ignora mensajes que llegan después de close()', () => {
    const onEvent = vi.fn();
    const h = openKlineStream('BTCUSDT', '1h', { onEvent });
    socket(0).onopen?.();
    h.close();
    socket(0).onmessage?.({ data: klineMsg(1) });
    expect(onEvent).not.toHaveBeenCalled();
  });

  it('entrega los mensajes mientras está abierto', () => {
    const onEvent = vi.fn();
    openKlineStream('BTCUSDT', '1h', { onEvent });
    socket(0).onopen?.();
    socket(0).onmessage?.({ data: klineMsg(7) });
    expect(onEvent).toHaveBeenCalledTimes(1);
  });
});
