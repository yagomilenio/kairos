import type { NewAlert, Provider } from '../../../packages/contract/src/client';
import { INTERVALS, type Interval } from '../../../src/binance';
import type { AlertStore } from './alerts';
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
  alerts?: AlertStore,
  relay?: (url: URL) => Promise<Response>,
): (request: Request) => Promise<Response> {
  const byId = new Map<string, Adapter>(adapters.map((a) => [a.id, a]));
  // Alpha Vantage y EODHD tienen muy pocas consultas al día: la búsqueda general no las gasta.
  const scarce: readonly Provider[] = ['alphavantage', 'eodhd'];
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

  async function newAlert(request: Request): Promise<NewAlert> {
    const body = (await request.json().catch(() => null)) as Partial<NewAlert> | null;
    const { symbol, direction, price } = body ?? {};
    const provider = body?.provider;
    if (!provider || !byId.has(provider)) throw bad('Proveedor no válido');
    if (typeof symbol !== 'string' || !SYMBOL_RE.test(symbol)) throw bad('Símbolo no válido');
    if (direction !== 'above' && direction !== 'below') throw bad('Dirección no válida');
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) throw bad('Precio no válido');
    return { provider, symbol, direction, price };
  }

  /** Devuelve null si la petición no es de dispositivos ni de alertas. */
  async function alertRoute(request: Request, path: string): Promise<Response | null> {
    if (!alerts) return null;
    const auth = request.headers.get('authorization');
    if (path === '/v1/devices' && request.method === 'POST') return Response.json(await alerts.register(), { status: 201 });
    if (path === '/v1/alerts' && request.method === 'GET') return Response.json(await alerts.list(auth, byId));
    if (path === '/v1/alerts' && request.method === 'POST') {
      return Response.json(await alerts.create(auth, await newAlert(request)), { status: 201 });
    }
    const id = /^\/v1\/alerts\/([A-Za-z0-9-]{1,64})$/.exec(path)?.[1];
    if (id && request.method === 'DELETE') {
      await alerts.remove(auth, id);
      return new Response(null, { status: 204 });
    }
    return null;
  }

  return async (request) => {
    try {
      const url = new URL(request.url);
      const handled = await alertRoute(request, url.pathname);
      if (handled) return handled;
      if (request.method !== 'GET') throw new ServiceError('not_found', 'Ruta desconocida');
      if (relay && url.pathname.startsWith('/relay/')) return await relay(url);
      return Response.json(await route(url));
    } catch (error) {
      // Cualquier otro error podría llevar la URL del proveedor con la clave: no se devuelve.
      const known = error instanceof ServiceError ? error : new ServiceError('upstream_error', 'Error interno');
      return Response.json({ code: known.code, message: known.message }, { status: known.status });
    }
  };
}
