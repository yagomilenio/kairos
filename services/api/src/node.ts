import { createServer, type IncomingMessage } from 'node:http';
import { createApp } from './app';
import { corsOrigins, createHandler, positiveInt, type Env } from './http';
import { createLimiter } from './limit';
import { createRelay } from './relay';
import { createServices } from './setup';
import { createStreamTunnel } from './stream';

/** Una alerta ocupa muy poco: se corta antes de acumular un cuerpo grande. */
async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req.setEncoding('utf8')) {
    body += chunk;
    if (body.length > 4096) throw new Error('cuerpo demasiado grande');
  }
  return body;
}

/**
 * Servidor HTTP sin arrancar. `clientHeader` es la cabecera donde la plataforma pone la IP del cliente;
 * solo sirve si la plataforma sobrescribe la que mande el cliente.
 */
export function createApiServer(env: Env, { clientHeader }: { clientHeader?: string } = {}) {
  const { keys, fetches, adapters, alerts } = createServices(env);
  const relay = createRelay({
    binance: { fetch: fetches.binance },
    coingecko: { fetch: fetches.coingecko, key: keys.coingecko },
    twelvedata: { fetch: fetches.twelvedata, key: keys.twelvedata },
    eodhd: { fetch: fetches.eodhd, key: keys.eodhd },
    alphavantage: { fetch: fetches.alphavantage, key: keys.alphavantage },
  });
  const app = createApp(adapters, alerts, relay);
  const hasKeys = Object.values(keys).some(Boolean);
  if (hasKeys) console.warn('Hay claves de proveedor: la API no pide token y cualquiera que llegue a ella gasta su cupo.');

  const allow = createLimiter(positiveInt(env, 'RATE_LIMIT_PER_MINUTE', 120));
  const proxyHops = clientHeader ? 1 : positiveInt(env, 'TRUSTED_PROXY_HOPS', 0);
  const handle = createHandler({
    app,
    allow,
    allowDevice: createLimiter(5, Date.now, 3_600_000),
    origins: corsOrigins(env, hasKeys),
    proxyHops,
  });

  const forwarded = (req: IncomingMessage) => {
    if (clientHeader) req.headers['x-forwarded-for'] = req.headers[clientHeader];
    const value = req.headers['x-forwarded-for'];
    return Array.isArray(value) ? value.join(',') : value;
  };

  const server = createServer((req, res) => {
    const forwardedFor = forwarded(req);
    readBody(req)
      .then((body) => handle({
        body,
        authorization: req.headers.authorization,
        method: req.method ?? 'GET',
        path: req.url ?? '/',
        remoteAddress: req.socket.remoteAddress ?? '',
        origin: req.headers.origin,
        forwardedFor,
      }))
      .then(async (response) => {
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      })
      .catch(() => {
        res.writeHead(400).end();
      });
  });

  const tunnel = createStreamTunnel({ allow, proxyHops });
  server.on('upgrade', (req, socket, head) => {
    forwarded(req);
    tunnel(req, socket, head);
  });

  return { server, adapters, alerts };
}
