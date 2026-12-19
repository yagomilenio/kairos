import { describe, expect, it } from 'vitest';
import { candlesToCsv, CSV_HEADER, exportFileName } from './export';

const c = (time: number, o: number, h: number, l: number, cl: number, v: number) => ({
  time,
  open: o,
  high: h,
  low: l,
  close: cl,
  volume: v,
});

describe('export: CSV', () => {
  it('sin velas solo escribe la cabecera', () => {
    expect(candlesToCsv([])).toBe(CSV_HEADER + '\n');
  });

  it('una fila por vela, con el tiempo en ISO UTC y los números sin redondear', () => {
    const csv = candlesToCsv([c(0, 1.5, 2, 1, 1.25, 10), c(60_000, 1.25, 3.125, 1.25, 3, 0.5)]);
    expect(csv.split('\n')).toEqual([
      CSV_HEADER,
      '1970-01-01T00:00:00.000Z,1.5,2,1,1.25,10',
      '1970-01-01T00:01:00.000Z,1.25,3.125,1.25,3,0.5',
      '',
    ]);
  });

  it('un tiempo no válido lanza en lugar de escribir basura', () => {
    expect(() => candlesToCsv([c(NaN, 1, 1, 1, 1, 1)])).toThrow(RangeError);
  });
});

describe('export: nombre de archivo', () => {
  const day = new Date('2026-12-19T23:59:59Z');

  it('compone símbolo, intervalo y fecha UTC', () => {
    expect(exportFileName('btcusdt', '1h', 'csv', day)).toBe('BTCUSDT_1h_20261219.csv');
    expect(exportFileName('ETHUSDT', '4h', 'png', day)).toBe('ETHUSDT_4h_20261219.png');
  });

  it('quita caracteres peligrosos y cae a valores por defecto si no queda nada', () => {
    expect(exportFileName('../BTC/USDT', '1d', 'csv', day)).toBe('BTCUSDT_1d_20261219.csv');
    expect(exportFileName('', '', 'png', day)).toBe('chart_iv_20261219.png');
  });
});
