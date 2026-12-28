import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiQuote } from './apiSource';
import { fetchStockQuote, quoteNote } from './quotes';
import { stockAlertPrice } from './watchAlerts';

vi.mock('./apiSource', async (original) => ({ ...(await original<typeof import('./apiSource')>()), apiQuote: vi.fn() }));

const signal = new AbortController().signal;
const today = Date.parse('2026-12-23T20:00:00Z');
const yesterday = Date.parse('2026-12-22T20:00:00Z');
const older = Date.parse('2026-12-21T20:00:00Z');
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

type Answer = Awaited<ReturnType<typeof apiQuote>>;
const eodhd = (time: number): Answer => ({ provider: 'eodhd', price: 11, changePercent: 10, time, currency: 'CAD' });
const alpha = (time: number): Answer => ({ provider: 'alphavantage', price: 22, changePercent: 10, time, currency: 'CAD' });

const answers = (first: Answer, second?: Answer) =>
  vi.mocked(apiQuote).mockImplementation(async (_symbol, _signal, only) => {
    if (!only) return first;
    if (!second) throw new Error('sin datos');
    return second;
  });

describe('Toronto por la API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T23:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('con el cierre del día marca la fuente y no pide el segundo proveedor', async () => {
    answers(eodhd(today));
    expect(await fetchStockQuote('CA:FFH', '', signal)).toEqual({ price: 11, changePct: 10, source: 'eodhd', time: today });
    expect(apiQuote).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['posterior', day('2026-12-23'), 'alpha'],
    ['anterior', day('2026-12-21'), 'eodhd'],
  ])('EODHD atrasado y cierre de Alpha %s: se queda %s', async (_name, time, source) => {
    answers(eodhd(yesterday), alpha(time));
    expect((await fetchStockQuote('CA:FFH', '', signal)).source).toBe(source);
  });

  it('EODHD atrasado y Alpha Vantage caído: se conserva el de EODHD', async () => {
    answers(eodhd(yesterday));
    expect(await fetchStockQuote('CA:FFH', '', signal)).toMatchObject({ source: 'eodhd', stale: true, pending: true });
  });

  it.each([
    ['EODHD', eodhd(older)],
    ['Alpha Vantage', alpha(day('2026-12-22'))],
  ])('un cierre antiguo de %s no dispara alertas y se vuelve a pedir', async (_name, first) => {
    answers(first);
    expect(await stockAlertPrice('CA:FFH', '', signal)).toEqual({ price: null, pending: true });
  });

  it('el cierre del día sirve para las alertas', async () => {
    answers(alpha(day('2026-12-23')));
    expect(await stockAlertPrice('CA:FFH', '', signal)).toBe(22);
  });

  it('sin variación en la respuesta, el fallo se ve', async () => {
    answers({ ...eodhd(today), changePercent: undefined });
    await expect(fetchStockQuote('CA:FFH', '', signal)).rejects.toThrow('variación');
  });

  it('la etiqueta dice de dónde y de cuándo es el precio', () => {
    const time = new Date(2026, 11, 24, 15, 5).getTime();
    expect(quoteNote({ price: 1, changePct: 0, source: 'eodhd', time })).toBe('retrasado, 24/12 15:05');
    expect(quoteNote({ price: 1, changePct: 0, source: 'eodhd', time, stale: true })).toBe('antiguo, 24/12 15:05');
    expect(quoteNote({ price: 1, changePct: 0, source: 'alpha', time: Date.UTC(2026, 11, 23) })).toBe('cierre del 23/12');
    expect(quoteNote({ price: 1, changePct: 0 })).toBe('');
  });
});
