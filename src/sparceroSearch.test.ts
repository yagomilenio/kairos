import { describe, expect, it, vi } from 'vitest';
import { findStocks } from './results';

vi.mock('./keys', () => ({ getKey: () => 'propia' }));

const symbols = (query: string) => findStocks(query, true).map((s) => s.symbol);

describe('buscar por ISIN', () => {
  it('ofrece la bolsa del país del ISIN', () => {
    expect(symbols('de0007164600')).toEqual(['XETR:DE0007164600']);
  });

  it('admite elegir la bolsa con MIC:ISIN', () => {
    expect(symbols('XLON:DE0007164600')).toEqual(['XLON:DE0007164600']);
  });

  it('ofrece todas las bolsas si el país no tiene una', () => {
    expect(symbols('IE00B4L5Y983')).toHaveLength(12);
  });
});
