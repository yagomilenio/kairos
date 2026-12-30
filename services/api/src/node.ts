import { createServer } from 'node:http';
import { createApiHandler } from './handler';
import type { Env } from './http';
import { createStreamTunnel } from './stream';

/** Servidor HTTP sin arrancar. */
export function createApiServer(env: Env) {
  const { handle, allow, proxyHops } = createApiHandler(env);

  const server = createServer((req, res) => {
    const forwardedFor = req.headers['x-forwarded-for'];
    const apiKey = req.headers['x-api-key'];
    handle({
      method: req.method ?? 'GET',
      path: req.url ?? '/',
      remoteAddress: req.socket.remoteAddress ?? '',
      origin: req.headers.origin,
      authorization: req.headers.authorization,
      apiKey: typeof apiKey === 'string' ? apiKey : undefined,
      forwardedFor: Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor,
    })
      .then(async (response) => {
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      })
      .catch(() => {
        res.writeHead(400).end();
      });
  });

  server.on('upgrade', createStreamTunnel({ allow, proxyHops }));

  return { server };
}
