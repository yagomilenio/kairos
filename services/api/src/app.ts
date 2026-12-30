import type { Provider } from '../../../packages/contract/src/client';
import { INTERVALS, type Interval } from '../../../src/binance';
import { ServiceError, type Adapter } from './providers/common';

const SYMBOL_RE = /^[A-Za-z0-9._:/-]{1,40}$/;

const bad = (message: string) => new ServiceError('bad_request', message);

function integer(params: URLSearchParams, name: string, min: number, max: number): number | undefined {
  const raw = params.get(name);
  if (raw === null) return undefined;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) throw bad(`Parámetro ${name} no válido`);
  return value;
}

export function createApp(
  adapters: readonly Adapter[],
  relay?: (url: URL, authorization?: string | null, clientKey?: string) => Promise<Response>,
): (request: Request) => Promise<Response> {
  const byId = new Map<string, Adapter>(adapters.map((a) => [a.id, a]));
  // Alpha Vantage, EODHD y oanor tienen muy pocas consultas: la búsqueda general no las gasta.
  const scarce: readonly Provider[] = ['alphavantage', 'eodhd', 'oanor'];
  const searchable = adapters.filter((a) => !scarce.includes(a.id));

  function target(params: URLSearchParams): { adapter: Adapter; symbol: string } {
    const adapter = byId.get(params.get('provider') ?? '');
    if (!adapter) throw bad('Proveedor no válido');
    const symbol = params.get('symbol') ?? '';
    if (!SYMBOL_RE.test(symbol)) throw bad('Símbolo no válido');
    return { adapter, symbol };
  }

  async function search(params: URLSearchParams) {
    const q = params.get('q') ?? '';
    if (q.length < 1 || q.length > 40) throw bad('Parámetro q no válido');
    const results = await Promise.allSettled(searchable.map((a) => a.search(q)));
    const found = results.filter((r) => r.status === 'fulfilled');
    if (found.length === 0) throw (results[0] as PromiseRejectedResult | undefined)?.reason ?? new ServiceError('not_configured', 'No hay proveedores');
    return found.flatMap((r) => r.value);
  }

  async function route(url: URL): Promise<unknown> {
    const params = url.searchParams;
    switch (url.pathname) {
      case '/health':
        return { status: 'ok' };
      case '/v1/search':
        return search(params);
      case '/v1/quote': {
        const { adapter, symbol } = target(params);
        return adapter.quote(symbol);
      }
      case '/v1/candles': {
        const { adapter, symbol } = target(params);
        const interval = params.get('interval') as Interval;
        if (!INTERVALS.includes(interval)) throw bad('Parámetro interval no válido');
        const limit = integer(params, 'limit', 1, 1000) ?? 300;
        const before = integer(params, 'before', 0, Number.MAX_SAFE_INTEGER);
        return adapter.candles({ symbol, interval, limit, before });
      }
      default:
        throw new ServiceError('not_found', 'Ruta desconocida');
    }
  }

  return async (request) => {
    try {
      const url = new URL(request.url);
      if (request.method !== 'GET') throw new ServiceError('not_found', 'Ruta desconocida');
      if (relay && url.pathname.startsWith('/relay/')) return await relay(url, request.headers.get('authorization'), request.headers.get('x-api-key') ?? undefined);
      return Response.json(await route(url));
    } catch (error) {
      // Cualquier otro error podría llevar la URL del proveedor con la clave: no se devuelve.
      const known = error instanceof ServiceError ? error : new ServiceError('upstream_error', 'Error interno');
      return Response.json({ code: known.code, message: known.message }, { status: known.status });
    }
  };
}
