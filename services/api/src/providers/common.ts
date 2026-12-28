import type { ApiCandle, ErrorCode, Provider, Quote, SymbolMatch } from '../../../../packages/contract/src/client';
import type { Interval } from '../../../../src/binance';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  no_data: 404,
  plan_restricted: 403,
  quota_exceeded: 429,
  not_configured: 503,
  upstream_error: 502,
};

/** Error que se puede devolver tal cual al cliente: el mensaje nunca lleva URL ni clave. */
export class ServiceError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ServiceError';
    this.status = STATUS[code];
  }
}

export interface CandleRequest {
  symbol: string;
  interval: Interval;
  limit: number;
  /** Milisegundos: solo velas anteriores. */
  before?: number;
}

export interface Adapter {
  id: Provider;
  search(query: string): Promise<SymbolMatch[]>;
  quote(symbol: string): Promise<Quote>;
  candles(request: CandleRequest): Promise<ApiCandle[]>;
}

export interface AdapterOptions {
  key?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

/** Pide JSON y traduce los fallos HTTP sin reintentar: un 403 de plan no mejora repitiendo. */
export async function getJson(name: string, url: string, options: AdapterOptions, headers?: Record<string, string>): Promise<unknown> {
  let res: Response;
  try {
    res = await (options.fetch ?? fetch)(url, { headers, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new ServiceError('upstream_error', `${name} no responde`);
  }
  if (res.status === 401) throw new ServiceError('not_configured', `${name} rechaza la clave del servidor`);
  if (res.status === 403) throw new ServiceError('plan_restricted', `El plan de ${name} no incluye este dato`);
  if (res.status === 404) throw new ServiceError('not_found', `${name} no conoce el símbolo`);
  if (res.status === 402 || res.status === 429) throw new ServiceError('quota_exceeded', `Sin cuota de ${name}`);
  if (!res.ok) throw new ServiceError('upstream_error', `${name} respondió ${res.status}`);
  try {
    return await res.json();
  } catch {
    throw new ServiceError('upstream_error', `${name} devolvió una respuesta no válida`);
  }
}

export function requireKey(name: string, key: string | undefined): string {
  if (!key) throw new ServiceError('not_configured', `${name} no está configurado en el servidor`);
  return key;
}
