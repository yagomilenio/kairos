import { describe, expect, it } from 'vitest';
import { parseMansaSearch } from './mansa';

const row = { ticker: 'MTNN', name: 'MTN Nigeria', exchange: 'NGX', currency: 'NGN', price: 250, change_pct: -1.5, last_updated: '2026-12-29T15:00:00Z' };

describe('MansaAPI', () => {
  it('lee precio, variación y momento del dato', () => {
    expect(parseMansaSearch({ success: true, data: [row] })).toEqual([
      { ticker: 'MTNN', name: 'MTN Nigeria', exchange: 'NGX', currency: 'NGN', price: 250, changePct: -1.5, time: Date.parse(row.last_updated) },
    ]);
  });

  it('descarta filas sin precio válido y admite que falten variación y fecha', () => {
    const data = [null, { ...row, price: 0 }, { ...row, change_pct: null, last_updated: undefined }];
    expect(parseMansaSearch({ success: true, data })).toMatchObject([{ ticker: 'MTNN', changePct: null, time: null }]);
  });

  it.each([null, { success: false }, { success: true, data: {} }])('rechaza la respuesta %j', (body) => {
    expect(() => parseMansaSearch(body)).toThrow();
  });
});
