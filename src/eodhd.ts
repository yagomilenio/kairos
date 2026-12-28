/** Toronto (TSX) con EODHD, solo en Android: la consulta, la caché y el cupo los lleva el puente, que comparte con el widget. */
import { Capacitor } from '@capacitor/core';
import { getKey } from './keys';
import { stockParts } from './stockSymbol';
import { widgetBridge as bridge } from './widgetBridge';

export const EODHD_KEY_STORAGE = 'kairos:eodhd:key';

export interface TorontoQuote {
  /** Milisegundos desde 1970. */
  time: number;
  close: number;
  previousClose: number;
  /** Anterior a la última sesión con precios. */
  stale: boolean;
  /** De la caché, con el cierre de la última sesión todavía sin recoger. */
  pending?: boolean;
}

export const eodhdKey = (): string => getKey(EODHD_KEY_STORAGE);

export const usesEodhd = (symbol: string): boolean =>
  Capacitor.getPlatform() === 'android' && stockParts(symbol)?.country === 'Canada' && eodhdKey() !== '';

export const fetchEodhdQuote = (symbol: string): Promise<TorontoQuote> => bridge.torontoQuote({ ticker: stockParts(symbol)!.ticker });
