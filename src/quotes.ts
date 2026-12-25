/** Precio y variación de los favoritos para la pantalla de inicio de la app. */
import { timeoutSignal } from './abort';
import { fetchAlphaCandles, usesAlpha } from './alphavantage';
import { fetchEodhdQuote, usesEodhd } from './eodhd';
import { limitKind, withLimit } from './rateLimit';
import { stockParts } from './stockSymbol';
import { TWELVE_REST } from './twelvedata';

export interface Quote {
  price: number;
  changePct: number;
  /** Cotización atrasada: se enseña marcada y no dispara alertas. */
  stale?: boolean;
}

/** Cada acción cuesta una consulta del cupo gratuito (8 por minuto, 800 al día). */
const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; quote: Quote }>();

interface Body {
  status?: string;
  code?: number;
  message?: string;
  close?: string;
  percent_change?: string;
}

export function parseQuote(body: unknown): Quote {
  const b = (body ?? {}) as Body;
  if (b.status === 'error') throw new Error(b.code === 401 ? 'Clave de Twelve Data no válida' : (b.message ?? 'Error de Twelve Data'));
  const price = Number(b.close);
  const changePct = Number(b.percent_change);
  if (!(price > 0) || !Number.isFinite(changePct)) throw new Error('Respuesta no válida de Twelve Data');
  return { price, changePct };
}

export async function fetchStockQuote(symbol: string, key: string, signal: AbortSignal, maxAgeMs = TTL_MS): Promise<Quote> {
  // la caché y el cupo de EODHD van en el puente nativo
  if (usesEodhd(symbol)) {
    const q = await fetchEodhdQuote(symbol);
    return { price: q.close, changePct: (q.close / q.previousClose - 1) * 100, stale: q.stale };
  }
  if (usesAlpha(symbol)) {
    // último cierre frente al anterior, con la misma caché que la gráfica
    const [prev, last] = await fetchAlphaCandles(symbol, '1d', 2);
    if (!last) throw new Error('Sin datos de Alpha Vantage');
    return { price: last.close, changePct: (last.close / prev.close - 1) * 100 };
  }
  const id = `${key}|${symbol}`;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.quote;
  const parts = stockParts(symbol);
  if (!parts) throw new Error(`Símbolo de acción no válido: ${symbol}`);
  const p = new URLSearchParams({ symbol: parts.ticker, country: parts.country, apikey: key });
  if (parts.exchange) p.set('exchange', parts.exchange);
  const quote = await withLimit<Quote>(
    key,
    async () => {
      const res = await fetch(`${TWELVE_REST}/quote?${p.toString()}`, { signal: timeoutSignal(20_000, signal) });
      // El cuerpo de un 5xx puede ser HTML: se lanza antes de leerlo.
      if (res.status >= 500) throw new Error(`Twelve Data ${res.status}`);
      const body = (await res.json()) as Body | null;
      return res.status === 429 || body?.code === 429 ? { limited: limitKind(body?.message) } : { value: parseQuote(body) };
    },
    signal,
  );
  cache.set(id, { at: Date.now(), quote });
  return quote;
}
