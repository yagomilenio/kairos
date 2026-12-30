import type { ApiCandle, SymbolMatch } from '../../../../../packages/contract/src/client';
import { periodStart } from '../../../../../src/alphavantage';
import type { Interval } from '../../../../../src/binance';
import { stockParts } from '../../../../../src/stockSymbol';
import { ServiceError } from '../common';
import type { OanorGet, OanorMarket } from './types';

const API = 'uae-stock-api';
const DAY_MS = 86_400_000;
const LIST_TTL_MS = 3_600_000;
const MAX_BARS = 5000;
const NATIVE: readonly Interval[] = ['1m', '5m', '15m', '30m', '1h', '1d'];
/** Velas diarias que cubren de sobra un periodo agrupado. */
const DAYS_PER: Partial<Record<Interval, number>> = { '1w': 6, '1M': 24 };

interface Listed {
  ticker: string;
  company: string;
  exchange: string;
}

const invalid = () => new ServiceError('upstream_error', 'oanor devolvió una respuesta no válida');
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

// El screener trae el mercado entero en una llamada: se reutiliza para no gastar cupo en cada búsqueda.
const lists = new WeakMap<OanorGet, { at: number; rows: Promise<Listed[]> }>();

function listed(get: OanorGet): Promise<Listed[]> {
  const cached = lists.get(get);
  if (cached && Date.now() - cached.at < LIST_TTL_MS) return cached.rows;
  const rows = get(API, 'v1/screener', { limit: '200' }).then((data) => {
    const results = (data as { results?: unknown } | null)?.results;
    if (!Array.isArray(results)) throw invalid();
    return results as Listed[];
  });
  lists.set(get, { at: Date.now(), rows });
  rows.catch(() => lists.delete(get));
  return rows;
}

function toCandle(bar: Record<string, unknown>): ApiCandle[] {
  const time = Date.parse(String(bar.time));
  const open = num(bar.open);
  const high = num(bar.high);
  const low = num(bar.low);
  const close = num(bar.close);
  if (Number.isNaN(time) || open === undefined || high === undefined || low === undefined || close === undefined) return [];
  return [{ time, open, high, low, close, volume: num(bar.volume) ?? 0 }];
}

function group(days: ApiCandle[], interval: Interval): ApiCandle[] {
  const out: ApiCandle[] = [];
  for (const day of days) {
    let date = day.time - (day.time % DAY_MS);
    // Hasta 2021 la semana bursátil empezaba en domingo: cuenta con la semana siguiente.
    if (interval === '1w' && new Date(date).getUTCDay() === 0) date += DAY_MS;
    const time = periodStart(date, interval);
    const last = out[out.length - 1];
    if (last?.time !== time) out.push({ ...day, time });
    else {
      last.high = Math.max(last.high, day.high);
      last.low = Math.min(last.low, day.low);
      last.close = day.close;
      last.volume += day.volume;
    }
  }
  return out;
}

export const AE: OanorMarket = {
  prefix: 'AE',
  exchange: 'ADX/DFM',
  currency: 'AED',

  async quote(ticker, get) {
    const data = (await get(API, 'v1/quote', { codes: ticker })) as { quotes?: Record<string, unknown>[] } | null;
    const row = data?.quotes?.[0];
    if (!row) throw new ServiceError('not_found', 'oanor no conoce el símbolo');
    const price = num(row.price);
    const time = Date.parse(String(row.market_time));
    if (price === undefined || Number.isNaN(time)) throw invalid();
    const change = num(row.change);
    return {
      price,
      time,
      currency: AE.currency,
      changePercent: num(row.change_percent),
      open: num(row.open),
      high: num(row.high),
      low: num(row.low),
      previousClose: change === undefined ? undefined : Number((price - change).toFixed(6)),
    };
  },

  async search(query, get) {
    const needle = query.trim().toUpperCase();
    if (!needle) return [];
    const matches: SymbolMatch[] = [];
    for (const { ticker, company, exchange } of await listed(get)) {
      const symbol = `${AE.prefix}:${ticker}`;
      // Algún código (con guion bajo) no es un símbolo admitido por la app.
      if (!stockParts(symbol)) continue;
      if (!ticker.includes(needle) && !company.toUpperCase().includes(needle)) continue;
      matches.push({ provider: 'oanor', symbol, name: company, exchange, type: 'stock', currency: AE.currency });
    }
    return matches.sort((a, b) => Number(b.symbol === `AE:${needle}`) - Number(a.symbol === `AE:${needle}`)).slice(0, 20);
  },

  async candles(ticker, { interval, limit, before }, get) {
    const perPeriod = DAYS_PER[interval];
    if (!perPeriod && !NATIVE.includes(interval)) {
      throw new ServiceError('bad_request', `oanor no ofrece velas de ${interval}`);
    }
    const bars = Math.min(limit * (perPeriod ?? 1), MAX_BARS);
    const params: Record<string, string> = { code: ticker, interval: perPeriod ? '1d' : interval, limit: String(bars) };
    if (before !== undefined) params.to = new Date(before - 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const data = (await get(API, 'v1/history', params)) as { bars?: Record<string, unknown>[] } | null;
    if (!Array.isArray(data?.bars)) throw invalid();
    let candles = data.bars.flatMap(toCandle);
    if (perPeriod) {
      candles = group(candles, interval);
      // Si la respuesta llegó recortada, el periodo más antiguo está incompleto.
      if (data.bars.length >= bars) candles = candles.slice(1);
    }
    return candles.filter((c) => before === undefined || c.time < before).slice(-limit);
  },
};
