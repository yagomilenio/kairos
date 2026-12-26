import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchStockQuote, quoteNote } from './quotes';
import { pollableStocks, stockAlertPrice } from './watchAlerts';

const { fetchEodhdQuote, alpha } = vi.hoisted(() => ({
  fetchEodhdQuote: vi.fn(),
  alpha: { usesAlpha: vi.fn(), fetchAlphaCandles: vi.fn(), alphaStale: vi.fn() },
}));

vi.mock('./alphavantage', () => alpha);
vi.mock('./eodhd', () => ({ usesEodhd: (s: string) => s.startsWith('CA:'), fetchEodhdQuote }));

const signal = new AbortController().signal;
const quote = (stale: boolean) => ({ time: 0, close: 11, previousClose: 10, stale });

describe('Toronto con EODHD', () => {
  beforeEach(() => {
    fetchEodhdQuote.mockReset();
    vi.resetAllMocks();
  });

  const closes = () => {
    alpha.usesAlpha.mockReturnValue(true);
    alpha.fetchAlphaCandles.mockResolvedValue([{ close: 20 }, { close: 22 }]);
  };

  it('marca el precio de EODHD como retrasado', async () => {
    fetchEodhdQuote.mockResolvedValue(quote(false));
    expect((await fetchStockQuote('CA:FFH', '', signal)).source).toBe('eodhd');
  });

  it('si EODHD falla, usa el cierre de Alpha Vantage y lo dice', async () => {
    closes();
    fetchEodhdQuote.mockRejectedValue(new Error('No se pudo consultar EODHD'));
    const q = await fetchStockQuote('CA:FFH', '', signal);
    expect([q.price, q.source]).toEqual([22, 'alpha']);
  });

  it.each([
    [200, 'alpha'],
    [50, 'eodhd'],
  ])('EODHD caducado y cierre de Alpha en %s: se queda %s', async (time, source) => {
    alpha.usesAlpha.mockReturnValue(true);
    alpha.fetchAlphaCandles.mockResolvedValue([{ close: 20 }, { close: 22, time }]);
    fetchEodhdQuote.mockResolvedValue({ ...quote(true), time: 100 });
    expect((await fetchStockQuote('CA:FFH', '', signal)).source).toBe(source);
  });

  it('EODHD caducado y Alpha Vantage caído: se conserva el de EODHD', async () => {
    alpha.usesAlpha.mockReturnValue(true);
    alpha.fetchAlphaCandles.mockRejectedValue(new Error('x'));
    fetchEodhdQuote.mockResolvedValue(quote(true));
    expect(await fetchStockQuote('CA:FFH', '', signal)).toMatchObject({ source: 'eodhd', stale: true });
  });

  it('un cierre de Alpha también antiguo no quita el cierre pendiente', async () => {
    alpha.usesAlpha.mockReturnValue(true);
    alpha.alphaStale.mockReturnValue(true);
    alpha.fetchAlphaCandles.mockResolvedValue([{ close: 20 }, { close: 22, time: 200 }]);
    fetchEodhdQuote.mockResolvedValue({ ...quote(true), time: 100, pending: true });
    expect(await stockAlertPrice('CA:FFH', '', signal)).toEqual({ price: null, pending: true });
  });

  it('sin clave de Alpha Vantage, el fallo de EODHD se ve', async () => {
    fetchEodhdQuote.mockRejectedValue(new Error('No se pudo consultar EODHD'));
    await expect(fetchStockQuote('CA:FFH', '', signal)).rejects.toThrow('EODHD');
  });

  it('un cierre caducado de Alpha Vantage no dispara alertas', async () => {
    closes();
    alpha.alphaStale.mockReturnValue(true);
    fetchEodhdQuote.mockRejectedValue(new Error('x'));
    expect(await stockAlertPrice('CA:FFH', '', signal)).toEqual({ price: null, pending: true });
  });

  it('la etiqueta dice de dónde y de cuándo es el precio', () => {
    const time = new Date(2026, 11, 24, 15, 5).getTime();
    expect(quoteNote({ price: 1, changePct: 0, source: 'eodhd', time })).toBe('retrasado, 24/12 15:05');
    expect(quoteNote({ price: 1, changePct: 0, source: 'eodhd', time, stale: true })).toBe('antiguo, 24/12 15:05');
    expect(quoteNote({ price: 1, changePct: 0, source: 'alpha', time: Date.UTC(2026, 11, 23) })).toBe('cierre del 23/12');
    expect(quoteNote({ price: 1, changePct: 0 })).toBe('');
  });

  it('calcula la variación sobre el cierre anterior', async () => {
    fetchEodhdQuote.mockResolvedValue(quote(false));
    const q = await fetchStockQuote('CA:FFH', '', signal);
    expect(q.price).toBe(11);
    expect(q.changePct).toBeCloseTo(10);
    expect(q.stale).toBe(false);
  });

  it('se consulta sin clave de Twelve Data', () => {
    expect(pollableStocks(['US:AAPL', 'CA:FFH'], '')).toEqual(['CA:FFH']);
  });

  it.each([
    [false, 11],
    [true, null],
  ])('dato antiguo = %s: precio para la alerta %s', async (stale, expected) => {
    fetchEodhdQuote.mockResolvedValue(quote(stale));
    expect(await stockAlertPrice('CA:FFH', '', signal)).toBe(expected);
  });
});
