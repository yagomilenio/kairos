import type { ApiCandle, Quote, SymbolMatch } from '../../../../../packages/contract/src/client';
import type { CandleRequest } from '../common';

/** Pide una ruta de una API de oanor y devuelve su campo `data`. */
export type OanorGet = (api: string, path: string, params?: Record<string, string>) => Promise<unknown>;

/** Lo que un mercado no ofrece se deja sin definir. */
export interface OanorMarket {
  prefix: string;
  exchange: string;
  currency: string;
  quote?(ticker: string, get: OanorGet): Promise<Quote>;
  search?(query: string, get: OanorGet): Promise<SymbolMatch[]>;
  candles?(ticker: string, request: CandleRequest, get: OanorGet): Promise<ApiCandle[]>;
}
