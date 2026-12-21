import { describe, expect, it } from 'vitest';
import { consensus, fetchStock, sortStocks, toRow } from './stocks';

describe('stocks', () => {
  it('usa el periodo de recomendaciones más reciente', () => {
    expect(consensus([{ period: '2026-11-01', sell: 5 }, { period: '2026-12-01', strongBuy: 5 }])).toBe('Compra');
    expect(consensus([])).toBeNull();
  });

  it('trata como ausente un símbolo desconocido y pasa la capitalización a unidades', () => {
    expect(toRow('X', { c: 0, dp: 0 }, {}, {}, []).price).toBeNull();
    expect(toRow('X', { c: 10 }, { marketCapitalization: 2 }, {}, []).marketCap).toBe(2_000_000);
  });

  it('deja los ausentes al final en ambos sentidos', () => {
    const rows = [toRow('A', {}, {}, {}, []), toRow('B', { c: 1 }, {}, {}, [])];
    for (const dir of ['asc', 'desc'] as const) expect(sortStocks(rows, 'price', dir)[0].symbol).toBe('B');
  });

  it('manda la clave como parámetro, sin cabeceras, y explica un 401', async () => {
    const urls: string[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      expect(init?.headers).toBeUndefined();
      urls.push(url);
      return new Response('{}', { status: 401 });
    }) as unknown as typeof fetch;
    await expect(fetchStock('AAPL', 'secreta', undefined, fetcher)).rejects.toThrow('no válida');
    expect(urls.every((u) => u.endsWith('&token=secreta'))).toBe(true);
  });
});
