import { describe, expect, it } from 'vitest';
import { parseIndianQuote } from './indianapi';

const body = (over: Record<string, string> = {}, code = 'TCS') => ({
  companyProfile: { exchangeCodeNse: code },
  stockDetailsReusableData: { price: '100.50', percentChange: '-1.25', date: '30 Dec 2026', time: '10:30:00', ...over },
});
const now = Date.parse('2026-12-30T06:00:00Z');

describe('IndianAPI', () => {
  it('lee precio, variación y hora de la India', () => {
    expect(parseIndianQuote(body(), 'TCS', now)).toEqual({ price: 100.5, changePct: -1.25, time: Date.parse('2026-12-30T05:00:00Z'), stale: false });
  });

  it('marca como antiguo un precio de hace más de cuatro días', () => {
    expect(parseIndianQuote(body({ date: '24 Dec 2026' }), 'TCS', now).stale).toBe(true);
  });

  it('rechaza la respuesta de otra empresa', () => {
    expect(() => parseIndianQuote(body({}, 'OTRA'), 'TCS', now)).toThrow();
  });

  it.each<Record<string, string>>([{ price: '' }, { percentChange: 'n/a' }, { date: '' }])('rechaza datos incompletos %o', (over) => {
    expect(() => parseIndianQuote(body(over), 'TCS', now)).toThrow();
  });
});
