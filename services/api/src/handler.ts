import { createApp } from './app';
import { corsOrigins, createHandler, positiveInt, type Env } from './http';
import { createLimiter } from './limit';
import { createRelay } from './relay';
import { createServices } from './setup';

/** La API montada según las variables de entorno, sin atarse a un servidor concreto. */
export function createApiHandler(env: Env) {
  const { keys, fetches, adapters } = createServices(env);
  const relay = createRelay({
    binance: { fetch: fetches.binance },
    coingecko: { fetch: fetches.coingecko, key: keys.coingecko },
    twelvedata: { fetch: fetches.twelvedata, key: keys.twelvedata },
    eodhd: { fetch: fetches.eodhd, key: keys.eodhd },
    sparcero: { fetch: fetches.sparcero },
    nzxplorer: { fetch: fetches.nzxplorer },
    alphavantage: { fetch: fetches.alphavantage, key: keys.alphavantage },
    mansa: { fetch: fetches.mansa },
    sahmk: { fetch: fetches.sahmk },
    indianapi: { fetch: fetches.indianapi },
    oanor: { fetch: fetches.oanor, key: keys.oanor },
    jquants: { fetch: fetches.jquants },
  });
  const app = createApp(adapters, relay);
  const hasKeys = Object.values(keys).some(Boolean);
  if (hasKeys) console.warn('Hay claves de proveedor: la API no pide token y cualquiera que llegue a ella gasta su cupo.');

  const allow = createLimiter(positiveInt(env, 'RATE_LIMIT_PER_MINUTE', 120));
  const proxyHops = positiveInt(env, 'TRUSTED_PROXY_HOPS', 0);
  const handle = createHandler({ app, allow, origins: corsOrigins(env, hasKeys), proxyHops });

  return { handle, allow, proxyHops };
}
