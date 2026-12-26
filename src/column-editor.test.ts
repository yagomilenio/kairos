import { describe, expect, it } from 'vitest';
import { COLUMN_BY_KEY, matchesColumn, moveColumn } from './columns';

describe('editor de columnas', () => {
  it('mueve una columna y respeta los extremos', () => {
    expect(moveColumn(['price', 'rsi', 'adx'], 'rsi', -1)).toEqual(['rsi', 'price', 'adx']);
    expect(moveColumn(['price', 'rsi', 'adx'], 'rsi', 1)).toEqual(['price', 'adx', 'rsi']);
    expect(moveColumn(['price', 'rsi'], 'price', -1)).toEqual(['price', 'rsi']);
    expect(moveColumn(['price', 'rsi'], 'rsi', 1)).toEqual(['price', 'rsi']);
    expect(moveColumn(['price'], 'adx', 1)).toEqual(['price']);
  });

  it('busca sin distinguir acentos ni mayúsculas', () => {
    expect(matchesColumn(COLUMN_BY_KEY.high24h!, 'MAX')).toBe(true);
    expect(matchesColumn(COLUMN_BY_KEY.high24h!, 'rsi')).toBe(false);
    expect(matchesColumn(COLUMN_BY_KEY.rsi!, '  ')).toBe(true);
  });
});
