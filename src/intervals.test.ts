import { describe, expect, it } from 'vitest';
import { backfillLimit, candleCloseTime, INTERVALS, klinesUrl, minIntervalMs } from './binance';
import { fitInterval, intervalsFor } from './market';
import { sanitize } from './settings';
import { seriesUrl } from './twelvedata';

describe('temporalidades', () => {
  it('ofrece 30m, 2h, 12h y 1M en Binance, sin confundir 1m con 1M', () => {
    for (const iv of ['30m', '2h', '12h', '1M'] as const) expect(klinesUrl('BTCUSDT', iv)).toContain(`interval=${iv}&`);
    expect(INTERVALS).toContain('1m');
  });

  it('traduce las de Twelve Data y rechaza 12h', () => {
    const sent = (iv: '30m' | '2h' | '1M') => new URL(seriesUrl('US:AAPL', iv, 'k')).searchParams.get('interval');
    expect([sent('30m'), sent('2h'), sent('1M')]).toEqual(['30min', '2h', '1month']);
    expect(() => seriesUrl('US:AAPL', '12h', 'k')).toThrow('no ofrece');
  });

  it('no ofrece 12h en acciones y la sustituye por 1d', () => {
    expect(intervalsFor('US:AAPL')).not.toContain('12h');
    expect(intervalsFor('BTCUSDT')).toContain('12h');
    expect(fitInterval('US:AAPL', '12h')).toBe('1d');
    expect(fitInterval('US:AAPL', '2h')).toBe('2h');
  });

  it('corrige los ajustes guardados de una acción en 12h y conserva los de cripto', () => {
    const stock = sanitize({ symbol: 'US:AAPL', interval: '12h', extraIntervals: ['12h', '1M'] });
    expect([stock.interval, stock.extraIntervals]).toEqual(['1d', ['1d', '1M']]);
    expect(sanitize({ symbol: 'BTCUSDT', interval: '12h' }).interval).toBe('12h');
  });

  it('cierra los meses por calendario', () => {
    expect(candleCloseTime(Date.UTC(2028, 1, 1), '1M')).toBe(Date.UTC(2028, 2, 1));
    expect(candleCloseTime(Date.UTC(2026, 11, 1), '1M')).toBe(Date.UTC(2027, 0, 1));
  });

  it('el backfill mensual no pide de menos al cruzar febrero', () => {
    // febrero, marzo y abril: tres velas en 59 días
    expect(backfillLimit(Date.UTC(2027, 1, 1), Date.UTC(2027, 3, 1), minIntervalMs('1M'))).toBe(3);
  });
});
