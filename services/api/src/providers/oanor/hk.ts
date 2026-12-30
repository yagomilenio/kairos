import { ServiceError } from '../common';
import type { OanorGet, OanorMarket } from './types';

interface HkQuote {
  code?: string;
  name?: string;
  english_name?: string;
  price?: number;
  previous_close?: number;
  open?: number;
  high?: number;
  low?: number;
  change_percent?: number;
  as_of?: string;
}

const pad = (code: string) => code.padStart(5, '0');

async function fetchQuote(code: string, get: OanorGet): Promise<HkQuote> {
  const data = (await get('hkex-api', 'v1/quote', { codes: code })) as { quotes?: HkQuote[] } | null;
  const found = data?.quotes?.find((q) => q.code === code);
  if (!found) throw new ServiceError('not_found', 'oanor no conoce el símbolo');
  return found;
}

/** `as_of` llega como «2026/12/29 16:08:11», en hora de Hong Kong (UTC+8, sin horario de verano). */
const toEpoch = (asOf = '') => Date.parse(`${asOf.replaceAll('/', '-').replace(' ', 'T')}+08:00`);

export const HK: OanorMarket = {
  prefix: 'HK',
  exchange: 'HKEX',
  currency: 'HKD',

  async quote(ticker, get) {
    if (!/^\d{1,5}$/.test(ticker)) throw new ServiceError('not_found', 'oanor no conoce el símbolo');
    const q = await fetchQuote(pad(ticker), get);
    const time = toEpoch(q.as_of);
    if (!q.price || !Number.isFinite(time)) throw new ServiceError('no_data', 'oanor no tiene precio para este símbolo');
    return {
      price: q.price,
      time,
      currency: 'HKD',
      ...(typeof q.change_percent === 'number' && { changePercent: q.change_percent }),
      ...(q.open && { open: q.open }),
      ...(q.high && { high: q.high }),
      ...(q.low && { low: q.low }),
      ...(q.previous_close && { previousClose: q.previous_close }),
    };
  },

  // La API no busca por nombre. Se exigen 3 cifras para no gastar cupo mientras se teclea.
  async search(query, get) {
    const code = query.trim();
    if (!/^\d{3,5}$/.test(code)) return [];
    try {
      const q = await fetchQuote(pad(code), get);
      return [{ provider: 'oanor', symbol: `HK:${pad(code)}`, name: q.english_name || q.name || pad(code), exchange: 'HKEX', currency: 'HKD' }];
    } catch (error) {
      if (error instanceof ServiceError && error.code === 'not_found') return [];
      throw error;
    }
  },
};
