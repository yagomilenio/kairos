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
  /** Anterior en más de un día al último cierre. */
  stale: boolean;
}

export const eodhdKey = (): string => getKey(EODHD_KEY_STORAGE);

export const usesEodhd = (symbol: string): boolean =>
  Capacitor.getPlatform() === 'android' && stockParts(symbol)?.country === 'Canada' && eodhdKey() !== '';

export const fetchEodhdQuote = (symbol: string): Promise<TorontoQuote> => bridge.torontoQuote({ ticker: stockParts(symbol)!.ticker });
