import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchStockQuote } from './quotes';
import { pollableStocks, stockAlertPrice } from './watchAlerts';

const { fetchEodhdQuote } = vi.hoisted(() => ({ fetchEodhdQuote: vi.fn() }));

vi.mock('./eodhd', () => ({ usesEodhd: (s: string) => s.startsWith('CA:'), fetchEodhdQuote }));

const signal = new AbortController().signal;
const quote = (stale: boolean) => ({ time: 0, close: 11, previousClose: 10, stale });

describe('Toronto con EODHD', () => {
  beforeEach(() => fetchEodhdQuote.mockReset());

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
