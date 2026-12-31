/** Precio y variación de los favoritos para la pantalla de inicio de la app. */
import { tr } from './i18n';
import { timeoutSignal } from './abort';
import { alphaStale, fetchAlphaCandles, usesAlpha } from './alphavantage';
import { apiQuote, usesApi } from './apiSource';
import { apiFetch } from './apiTransport';
import { fetchEodhdQuote, usesEodhd } from './eodhd';
import { fetchEodhdCandles, usesEodhdHistory } from './eodhdHistory';
import { fetchIndianQuote, usesIndian } from './indianapi';
import { fetchJQuantsCandles, usesJQuants } from './jquants';
import { lastSessionDay, torontoDay } from './marketCalendar';
import { oanorQuote, usesOanor } from './oanor';
import { limitKind, withLimit } from './rateLimit';
import { fetchSahmkQuote, usesSahmk } from './sahmk';
import { fetchSparceroQuote, isSparceroSymbol, sparceroKey } from './sparcero';
import { stockParts } from './stockSymbol';
import { TWELVE_REST } from './twelvedata';

export interface Quote {
  price: number;
  changePct: number;
  /** Cotización atrasada: se enseña marcada y no dispara alertas. */
  stale?: boolean;
  /** Falta el cierre de la última sesión: hay que volver a pedirlo. */
  pending?: boolean;
  /** Solo cuando el precio no es el de Twelve Data: con retraso (EODHD, J-Quants, SAHMK, Sparcero) o de cierre (Alpha Vantage). */
  source?: 'eodhd' | 'alpha' | 'sahmk' | 'sparcero' | 'indianapi' | 'jquants' | 'eodclose';
  /** Momento del dato en milisegundos; va con source. */
  time?: number;
}

const two = (n: number) => String(n).padStart(2, '0');

/** Aviso que acompaña al precio; vacío si no hay nada que advertir. */
export function quoteNote({ source, time, stale }: Quote): string {
  if (!source || time === undefined) return stale ? tr('antiguo', 'outdated') : '';
  const d = new Date(time);
  // Alpha Vantage fecha el cierre a medianoche UTC: en hora local podría salir el día anterior
  if (source === 'alpha' || source === 'eodclose') return `${tr('cierre del', 'close of')} ${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}`;
  if (source === 'jquants') return `${tr('cierre del', 'close of')} ${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}, ${tr('12 semanas de retraso', 'delayed 12 weeks')}`;
  const when = `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
  return `${stale ? tr('antiguo', 'outdated') : tr('retrasado', 'delayed')}, ${when}`;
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
  if (b.status === 'error') throw new Error(b.code === 401 ? tr('Clave de Twelve Data no válida', 'Invalid Twelve Data key') : (b.message ?? tr('Error de Twelve Data', 'Twelve Data error')));
  const price = Number(b.close);
  const changePct = Number(b.percent_change);
  if (!(price > 0) || !Number.isFinite(changePct)) throw new Error(tr('Respuesta no válida de Twelve Data', 'Invalid response from Twelve Data'));
  return { price, changePct };
}

/** Último cierre frente al anterior, con la misma caché que la gráfica. */
async function alphaQuote(symbol: string): Promise<Quote> {
  const [prev, last] = await fetchAlphaCandles(symbol, '1d', 2);
  if (!last) throw new Error(tr('Sin datos de Alpha Vantage', 'No data from Alpha Vantage'));
  const quote: Quote = {
    price: last.close,
    changePct: (last.close / prev.close - 1) * 100,
    stale: alphaStale(symbol, '1d'),
    source: 'alpha',
    time: last.time,
  };
  // Un cierre antiguo deja el último sin recoger: el sondeo tiene que volver a pedirlo.
  if (quote.stale) quote.pending = true;
  return quote;
}

/** Siempre atrasada: no debe disparar alertas. */
async function jquantsQuote(symbol: string): Promise<Quote> {
  const [prev, last] = await fetchJQuantsCandles(symbol, '1d', 2);
  if (!last) throw new Error(tr('J-Quants no tiene datos de este valor', 'J-Quants has no data for this symbol'));
  return { price: last.close, changePct: (last.close / prev.close - 1) * 100, stale: true, source: 'jquants', time: last.time };
}

/** Cierre diario: no debe disparar alertas. */
async function eodhdCloseQuote(symbol: string): Promise<Quote> {
  const [prev, last] = await fetchEodhdCandles(symbol, '1d', 2);
  if (!last) throw new Error(tr('EODHD no tiene datos de este valor', 'EODHD has no data for this symbol'));
  return { price: last.close, changePct: (last.close / prev.close - 1) * 100, stale: true, source: 'eodclose', time: last.time };
}

async function quoteFromApi(symbol: string, signal: AbortSignal): Promise<Quote> {
  const first = await apiQuote(symbol, signal);
  const delayed = readApiQuote(first);
  if (first.provider !== 'eodhd' || !delayed.stale) return delayed;
  // EODHD atrasado: el cierre de Alpha Vantage solo lo sustituye si es posterior
  const close = await apiQuote(symbol, signal, 'alphavantage').then(readApiQuote).catch(() => null);
  return close && close.time! > delayed.time! ? close : delayed;
}

function readApiQuote(q: Awaited<ReturnType<typeof apiQuote>>): Quote {
  if (q.changePercent === undefined) throw new Error(tr('La API no da la variación de este valor', 'The API has no price change for this symbol'));
  const quote: Quote = { price: q.price, changePct: q.changePercent };
  if (q.provider === 'eodhd' || q.provider === 'alphavantage') {
    quote.source = q.provider === 'eodhd' ? 'eodhd' : 'alpha';
    quote.time = q.time;
    // Alpha Vantage fecha el cierre a medianoche UTC; EODHD da el instante, que se pasa a fecha de Toronto.
    const day = q.provider === 'eodhd' ? torontoDay(q.time) : q.time;
    if (day < lastSessionDay(Date.now())) {
      quote.stale = true;
      quote.pending = true;
    }
  }
  return quote;
}

export function fetchStockQuote(symbol: string, key: string, signal: AbortSignal, maxAgeMs = TTL_MS): Promise<Quote> {
  if (usesIndian(symbol)) return fetchIndianQuote(symbol, signal).then((q) => ({ ...q, source: 'indianapi' as const }));
  if (usesOanor(symbol)) return oanorQuote(symbol);
  if (usesJQuants(symbol)) return jquantsQuote(symbol);
  if (usesEodhdHistory(symbol)) return eodhdCloseQuote(symbol);
  return usesApi(symbol) && !usesEodhd(symbol) ? quoteFromApi(symbol, signal) : ownQuote(symbol, key, signal, maxAgeMs);
}

async function ownQuote(symbol: string, key: string, signal: AbortSignal, maxAgeMs: number): Promise<Quote> {
  if (usesSahmk(symbol)) {
    const { stale, ...q } = await fetchSahmkQuote(symbol);
    return { ...q, stale, source: 'sahmk' };
  }
  // la caché y el cupo de EODHD van en el puente nativo
  if (usesEodhd(symbol)) {
    let delayed: Quote;
    try {
      const q = await fetchEodhdQuote(symbol);
      delayed = { price: q.close, changePct: (q.close / q.previousClose - 1) * 100, stale: q.stale, source: 'eodhd', time: q.time };
      if (q.pending) delayed.pending = true;
    } catch (e) {
      if (!usesAlpha(symbol)) throw e;
      return alphaQuote(symbol);
    }
    if (!delayed.stale || !usesAlpha(symbol)) return delayed;
    // caché caducada de EODHD: el cierre de Alpha Vantage solo la sustituye si es posterior
    const close = await alphaQuote(symbol).catch(() => null);
    if (!close || close.time! <= delayed.time!) return delayed;
    // solo se reintenta si EODHD también espera el cierre: cada ronda pasa por su cupo
    if (!delayed.pending) delete close.pending;
    return close;
  }
  if (usesAlpha(symbol)) return alphaQuote(symbol);
  if (isSparceroSymbol(symbol)) {
    const id = `${sparceroKey()}|${symbol}`;
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < maxAgeMs) return hit.quote;
    const quote: Quote = { ...(await fetchSparceroQuote(symbol, signal)), source: 'sparcero' };
    cache.set(id, { at: Date.now(), quote });
    return quote;
  }
  const id = `${key}|${symbol}`;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.quote;
  const parts = stockParts(symbol);
  if (!parts) throw new Error(`${tr('Símbolo de acción no válido', 'Invalid stock symbol')}: ${symbol}`);
  const p = new URLSearchParams({ symbol: parts.ticker, country: parts.country, apikey: key });
  if (parts.exchange) p.set('exchange', parts.exchange);
  const quote = await withLimit<Quote>(
    key,
    async () => {
      const res = await apiFetch(`${TWELVE_REST}/quote?${p.toString()}`, { signal: timeoutSignal(20_000, signal) });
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
