/** Relé de las rutas de proveedor que usan los clientes: su clave si la mandan; si no, la del servidor. */
import { ServiceError } from './providers/common';

export type RelayProvider = 'binance' | 'coingecko' | 'twelvedata' | 'alphavantage' | 'eodhd' | 'mansa' | 'sahmk' | 'sparcero' | 'indianapi' | 'oanor' | 'jquants';

export interface Upstream {
  fetch: typeof fetch;
  key?: string;
}

interface Route {
  base: string;
  paths: RegExp;
  /** Sin clave en el servidor no se llama al proveedor. */
  needsKey: boolean;
  keyParam?: string;
  keyHeader?: string;
  /** La clave es la del usuario y llega en `Authorization: Bearer`; el servidor no tiene. */
  bearer?: boolean;
  /** La clave del usuario llega en X-Api-Key, nunca en la URL. */
  ownHeader?: boolean;
  /** La clave llega en `keyParam` pero al proveedor solo va en la cabecera. */
  headerOnly?: boolean;
  /** Las condiciones del proveedor solo permiten la clave de quien pregunta: la del servidor no se usa. */
  ownKeyOnly?: boolean;
  /** Rutas de `paths` en las que la clave del servidor tampoco se usa. */
  ownKeyPaths?: RegExp;
}

export const ROUTES: Record<RelayProvider, Route> = {
  binance: { base: 'https://data-api.binance.vision/', paths: /^api\/v3\/(klines|ticker\/24hr|ticker\/price)$/, needsKey: false },
  coingecko: { base: 'https://api.coingecko.com/api/v3/', paths: /^coins\/markets$/, needsKey: false, keyHeader: 'x-cg-demo-api-key' },
  twelvedata: { base: 'https://api.twelvedata.com/', paths: /^(time_series|quote|symbol_search)$/, needsKey: true, keyParam: 'apikey' },
  alphavantage: { base: 'https://www.alphavantage.co/', paths: /^query$/, needsKey: true, keyParam: 'apikey' },
  eodhd: { base: 'https://eodhd.com/api/', paths: /^(real-time\/[A-Za-z0-9-]{1,15}\.TO|eod\/[A-Za-z0-9.-]{1,15}\.(SW|OL|AU|MX|SHG|SHE|KO|TW|BA|SN|LIM))$/, needsKey: true, keyParam: 'api_token', ownKeyPaths: /^eod\// },
  mansa: { base: 'https://mansaapi.com/api/v1/', paths: /^markets\/search$/, needsKey: true, bearer: true },
  sahmk: { base: 'https://api.sahmk.sa/api/v1/', paths: /^(quote\/\d{4}|companies)\/$/, needsKey: true, keyHeader: 'x-api-key' },
  sparcero: { base: 'https://mifid.sparcero.com/api/1.0/', paths: /^cgi\/(candles|last-prices-pc)\/$/, needsKey: true, keyParam: 'api_key', ownHeader: true },
  indianapi: { base: 'https://stock.indianapi.in/', paths: /^stock$/, needsKey: true, keyHeader: 'x-api-key' },
  oanor: {
    base: 'https://api.oanor.com/',
    paths: /^(uae-stock-api\/v1\/(screener|quote|history)|jse-api\/v1\/(market\/search|stock\/(quote|intraday|history))|hkex-api\/v1\/quote|newzealand-stock-api\/v1\/(screener|quote))$/,
    needsKey: true,
    keyParam: 'apikey',
    keyHeader: 'x-oanor-key',
    headerOnly: true,
  },
  jquants: { base: 'https://api.jquants.com/v2/', paths: /^equities\/bars\/daily$/, needsKey: true, keyParam: 'apikey', keyHeader: 'x-api-key', headerOnly: true, ownKeyOnly: true },
};

const CLIENT_KEYS = ['apikey', 'api_key', 'api_token', 'x_cg_demo_api_key', 'x_cg_pro_api_key'];

const bad = () => new ServiceError('bad_request', 'Parámetros no válidos');

export function createRelay(upstreams: Record<RelayProvider, Upstream>): (url: URL, authorization?: string | null, clientKey?: string) => Promise<Response> {
  return async (url, authorization, clientKey) => {
    const [, , provider = '', ...rest] = url.pathname.split('/');
    const path = rest.join('/');
    const route = Object.hasOwn(ROUTES, provider) ? ROUTES[provider as RelayProvider] : undefined;
    if (!route || !route.paths.test(path)) throw new ServiceError('not_found', 'Ruta desconocida');

    const params = new URLSearchParams(url.search);
    const own = route.bearer
      ? /^Bearer (\S+)$/.exec(authorization ?? '')?.[1]
      : route.ownHeader || (route.keyHeader === 'x-api-key' && !route.headerOnly)
        ? clientKey?.trim()
        : route.keyParam
          ? params.get(route.keyParam)?.trim()
          : undefined;
    for (const name of CLIENT_KEYS) params.delete(name);
    // varios símbolos en una consulta gastan varios créditos del proveedor
    if (provider === 'twelvedata' && params.get('symbol')?.includes(',') && path !== 'symbol_search') throw bad();
    if (provider === 'alphavantage') {
      const fn = params.get('function') ?? '';
      // los fundamentales solo con la clave de quien pregunta: gastarían el cupo del servidor
      const fundamentals = /^(EARNINGS|SPLITS)$/.test(fn);
      if (!/^TIME_SERIES_(DAILY|WEEKLY|MONTHLY)$/.test(fn) && !(fundamentals && own)) throw bad();
    }
    params.sort();

    const { fetch: request, key: serverKey } = upstreams[provider as RelayProvider];
    const ownOnly = route.ownKeyOnly || route.ownKeyPaths?.test(path);
    const key = own || (ownOnly ? undefined : serverKey);
    if (route.needsKey && !key) throw new ServiceError('not_configured', ownOnly ? 'Este proveedor necesita tu propia clave' : 'El servidor no tiene clave de este proveedor');
    if (key && route.keyParam && !route.headerOnly) params.set(route.keyParam, key);
    const headers = key && route.bearer ? { authorization: `Bearer ${key}` } : key && route.keyHeader ? { [route.keyHeader]: key } : undefined;

    let status: number;
    let body: string;
    try {
      const res = await request(`${route.base}${path}${params.size ? `?${params}` : ''}`, { headers, signal: AbortSignal.timeout(15_000) });
      status = res.status;
      body = await res.text();
    } catch {
      // el error original podría llevar la URL con la clave
      throw new ServiceError('upstream_error', 'No se pudo consultar al proveedor');
    }
    if (key) body = body.replaceAll(key, '***');
    return new Response(body, { status, headers: { 'content-type': 'application/json' } });
  };
}
