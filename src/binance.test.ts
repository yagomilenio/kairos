import { describe, expect, it } from 'vitest';
import { klinesUrl, mergeCandles, parseKline, parseKlineMessage, type RawKline } from './binance';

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
