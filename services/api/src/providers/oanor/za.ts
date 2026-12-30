import type { ApiCandle } from '../../../../../packages/contract/src/client';
import type { Interval } from '../../../../../src/binance';
import { stockParts } from '../../../../../src/stockSymbol';
import { ServiceError } from '../common';
import type { OanorGet, OanorMarket } from './types';

// La API ya entrega los precios en rand, no en céntimos como cotiza la JSE.
const API = 'jse-api';
const DAY = 86_400_000;
const HISTORY_DAYS = 3650;
const INTRADAY_MAX = 500;
const MINUTES: Partial<Record<Interval, string>> = { '5m': '5', '15m': '15', '30m': '30', '1h': '60' };

const monday = (time: number) => time - ((new Date(time).getUTCDay() + 6) % 7) * DAY;
const monthStart = (time: number) => Date.UTC(new Date(time).getUTCFullYear(), new Date(time).getUTCMonth(), 1);
const PERIODS: Partial<Record<Interval, (time: number) => number>> = { '1d': (time) => time, '1w': monday, '1M': monthStart };

interface Bar {
  date?: string;
  time?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

const positive = (n: unknown): n is number => typeof n === 'number' && n > 0;
const optional = (n: unknown) => (positive(n) ? n : undefined);

async function bars(get: OanorGet, path: string, params: Record<string, string>): Promise<ApiCandle[]> {
  const data = (await get(API, path, params)) as { items?: Bar[] } | null;
  if (!Array.isArray(data?.items)) throw new ServiceError('upstream_error', 'oanor devolvió una respuesta no válida');
  return data.items
    .flatMap(({ date, time, open, high, low, close, volume }) => {
      const at = Date.parse(time ?? date ?? '');
      if (Number.isNaN(at) || ![open, high, low, close].every(positive)) return [];
      return [{ time: at, open, high, low, close, volume: volume ?? 0 }];
    })
    .sort((a, b) => a.time - b.time);
}

function group(days: ApiCandle[], start: (time: number) => number): ApiCandle[] {
  const out: ApiCandle[] = [];
  for (const day of days) {
    const time = start(day.time);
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

export const ZA: OanorMarket = {
  prefix: 'ZA',
  exchange: 'JSE',
  currency: 'ZAR',

  async search(query, get) {
    const rows = (await get(API, 'v1/market/search', { q: query })) as { symbol: string; name: string }[] | null;
    if (!Array.isArray(rows)) throw new ServiceError('upstream_error', 'oanor devolvió una respuesta no válida');
    return rows.flatMap(({ symbol, name }) => {
      const id = `ZA:${symbol}`;
      return stockParts(id) ? [{ provider: 'oanor' as const, symbol: id, name, exchange: ZA.exchange, currency: ZA.currency }] : [];
    });
  },

  async quote(ticker, get) {
    const data = (await get(API, 'v1/stock/quote', { symbol: ticker })) as {
      price?: number;
      change?: number;
      change_pct?: number;
      open?: number;
      high?: number;
      low?: number;
    } | null;
    if (!positive(data?.price)) throw new ServiceError('no_data', 'oanor no tiene precio para este símbolo');
    const { price, change, change_pct, open, high, low } = data;
    return {
      price,
      // La respuesta no dice de cuándo es el precio; se usa la hora de la consulta.
      time: Date.now(),
      currency: ZA.currency,
      changePercent: change_pct ?? undefined,
      open: optional(open),
      high: optional(high),
      low: optional(low),
      previousClose: typeof change === 'number' ? Number((price - change).toFixed(4)) : undefined,
    };
  },

  async candles(ticker, { interval, limit, before }, get) {
    const minutes = MINUTES[interval];
    const period = PERIODS[interval];
    let candles: ApiCandle[];
    if (minutes) {
      const wanted = before === undefined ? Math.min(limit, INTRADAY_MAX) : INTRADAY_MAX;
      candles = await bars(get, 'v1/stock/intraday', { symbol: ticker, interval: minutes, limit: String(wanted) });
    } else if (period) {
      const days = await bars(get, 'v1/stock/history', { symbol: ticker, days: String(HISTORY_DAYS) });
      const from = Date.now() - HISTORY_DAYS * DAY;
      // La primera semana o mes puede quedar cortado por la ventana de la API.
      candles = group(days, period).filter((c) => interval === '1d' || c.time >= from);
    } else {
      throw new ServiceError('plan_restricted', 'oanor no ofrece este dato en este mercado');
    }
    if (candles.length === 0 && before === undefined) throw new ServiceError('no_data', 'oanor no tiene precios para este símbolo');
    return candles.filter((c) => before === undefined || c.time < before).slice(-limit);
  },
};
