/** Emiratos, Sudáfrica, Hong Kong y Nueva Zelanda con la clave de oanor de cada usuario, que solo se guarda en su navegador. */
import { createOanor } from '../services/api/src/providers/oanor';
import { ServiceError } from '../services/api/src/providers/common';
import { apiFetch, relayUrl } from './apiTransport';
import { usesNzx } from './nzxplorer';
import type { Interval } from './binance';
import { tr } from './i18n';
import { LOCALE } from './format';
import type { Candle } from './indicators';
import { getKey } from './keys';
import { stockParts, type StockMatch } from './stockSymbol';
import { PermanentError } from './twelvedata';

export const OANOR_KEY_STORAGE = 'kairos:oanor:key';
export const oanorKey = (): string => getKey(OANOR_KEY_STORAGE);

const INTERVALS_BY_MARKET: Record<string, readonly Interval[]> = {
  AE: ['1m', '5m', '15m', '30m', '1h', '1d', '1w', '1M', '1y'],
  ZA: ['5m', '15m', '30m', '1h', '1d', '1w', '1M', '1y'],
};
const market = (symbol: string) => symbol.slice(0, symbol.indexOf(':'));

const coveredByOanor = (symbol: string): boolean => /^(AE|ZA|HK|NZ):/.test(symbol) && stockParts(symbol) !== null && oanorKey() !== '';

/** NZXplorer manda en Nueva Zelanda: tiene velas y oanor solo el precio. */
export const usesOanor = (symbol: string): boolean => coveredByOanor(symbol) && !usesNzx(symbol);

/** Temporalidades de oanor, o null si las velas del símbolo salen de otra fuente (Hong Kong y Nueva Zelanda no tienen). */
export const oanorIntervals = (symbol: string): readonly Interval[] | null => (usesOanor(symbol) ? (INTERVALS_BY_MARKET[market(symbol)] ?? null) : null);

/** Con clave de oanor, los mercados sin velas: no se piden a otra fuente. */
export const oanorQuoteOnly = (symbol: string): boolean => usesOanor(symbol) && oanorIntervals(symbol) === null;

/** oanor no admite llamadas desde el navegador: pasan por el relé con la clave del usuario. */
const viaRelay: typeof fetch = (input, init) => {
  const url = new URL(String(input));
  url.searchParams.set('apikey', new Headers(init?.headers).get('x-oanor-key') ?? '');
  return apiFetch(`${relayUrl('oanor')}${url.pathname}${url.search}`, { signal: init?.signal });
};

async function ask<T>(call: (adapter: ReturnType<typeof createOanor>) => Promise<T>): Promise<T> {
  try {
    return await call(createOanor({ key: oanorKey(), fetch: viaRelay }));
  } catch (e) {
    if (!(e instanceof ServiceError)) throw e;
    if (e.code === 'not_configured') throw new PermanentError(tr('Clave de oanor no válida', 'Invalid oanor key'));
    if (e.code === 'quota_exceeded') throw new Error(tr('Sin cuota de oanor', 'oanor quota exceeded'));
    if (['bad_request', 'not_found', 'no_data', 'plan_restricted'].includes(e.code)) throw new PermanentError(e.message);
    throw e;
  }
}

export const oanorCandles = (symbol: string, interval: Interval, limit: number, before?: number): Promise<Candle[]> =>
  ask((adapter) => adapter.candles({ symbol, interval, limit, before }));

export async function oanorQuote(symbol: string): Promise<{ price: number; changePct: number }> {
  const quote = await ask((adapter) => adapter.quote(symbol));
  if (quote.changePercent === undefined) throw new Error(tr('oanor no da la variación de este valor', 'oanor has no price change for this symbol'));
  return { price: quote.price, changePct: quote.changePercent };
}

export function oanorNotice({ price, changePct }: { price: number; changePct: number }): string {
  const value = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(price);
  const change = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(changePct);
  return tr(
    `oanor no da histórico de este mercado, así que no hay gráfica. Último precio: ${value} (${change} %).`,
    `oanor has no history for this market, so there is no chart. Last price: ${value} (${change}%).`,
  );
}

/** El símbolo escrito entero (AE:EMAAR) se ofrece sin consultar a oanor, para no gastar cupo al teclear. */
export function typedOanor(query: string): StockMatch[] {
  const symbol = query.trim().toUpperCase();
  if (!coveredByOanor(symbol)) return [];
  const { ticker } = stockParts(symbol)!;
  return [{ symbol, ticker, name: ticker }];
}
