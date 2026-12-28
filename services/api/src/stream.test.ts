import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createStreamTunnel } from './stream';

const TOKEN = 'a'.repeat(32);
const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

async function listen(server: Server): Promise<number> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return (server.address() as AddressInfo).port;
}

async function connect(path: string, token: string) {
  const binance = createServer();
  binance.on('upgrade', (_req, socket) => {
    socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: x\r\n\r\nvela');
  });
  const upstreamPort = await listen(binance);
  const api = createServer();
  const request = ((options: object) => httpRequest({ ...options, host: '127.0.0.1', port: upstreamPort })) as typeof httpRequest;
  api.on('upgrade', createStreamTunnel({ token: TOKEN, request }));
  const port = await listen(api);

  return new Promise<{ status: number; data: string }>((done, fail) => {
    const client = httpRequest({
      host: '127.0.0.1',
      port,
      path,
      headers: {
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-key': 'k',
        'sec-websocket-protocol': `kairos, ${Buffer.from(token).toString('base64url')}`,
      },
    });
    client.on('response', (res) => done({ status: res.statusCode!, data: '' }));
    client.on('upgrade', (res, socket, head) => {
      let data = head.toString();
      socket.on('data', (chunk) => (data += chunk));
      socket.on('end', () => done({ status: res.statusCode!, data }));
    });
    client.on('error', fail);
    client.end();
  });
}

describe('túnel de velas en directo', () => {
  it('reenvía los datos con el token correcto', async () => {
    await expect(connect('/stream/ws/btcusdt@kline_1m', TOKEN)).resolves.toEqual({ status: 101, data: 'vela' });
  });

  it('rechaza un token incorrecto', async () => {
    await expect(connect('/stream/ws/btcusdt@kline_1m', 'otro')).resolves.toMatchObject({ status: 403 });
  });

  it('rechaza otras rutas', async () => {
    await expect(connect('/stream/ws/!ticker@arr', TOKEN)).resolves.toMatchObject({ status: 404 });
  });
});
