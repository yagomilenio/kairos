/** Túnel WebSocket hacia las velas en directo de Binance. */
import type { IncomingMessage, RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { Duplex } from 'node:stream';
import { clientAddress } from './http';

const PATH_RE = /^\/stream\/ws\/([a-z0-9]{5,20}@kline_(?:1m|5m|15m|30m|1h|2h|4h|12h|1d|1w|1M))$/;
const MAX_OPEN = 500;
const MAX_PER_CLIENT = 10;

export interface TunnelOptions {
  allow?: (client: string) => boolean;
  proxyHops?: number;
  request?: typeof httpsRequest;
}

export function createStreamTunnel({ allow = () => true, proxyHops = 0, request = httpsRequest }: TunnelOptions = {}) {
  let open = 0;
  const perClient = new Map<string, number>();
  return (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.on('error', () => socket.destroy());

    const stream = PATH_RE.exec(req.url ?? '')?.[1];
    const key = req.headers['sec-websocket-key'];
    if (!stream || !key) return void refuse('404 Not Found');
    // las apps anteriores mandan el token como segundo subprotocolo: se ignora
    const protocols = (req.headers['sec-websocket-protocol'] ?? '').split(',').map((p) => p.trim());
    const forwardedFor = req.headers['x-forwarded-for']?.toString();
    const client = clientAddress({ remoteAddress: req.socket.remoteAddress ?? '', forwardedFor }, proxyHops);
    const mine = perClient.get(client) ?? 0;
    if (!allow(client) || mine >= MAX_PER_CLIENT || open >= MAX_OPEN) return void refuse('429 Too Many Requests');

    const options: RequestOptions = {
      host: 'data-stream.binance.vision',
      path: `/ws/${stream}`,
      headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-key': key, 'sec-websocket-version': '13' },
    };
    const upstream = request(options);
    open++;
    perClient.set(client, mine + 1);
    socket.once('close', () => {
      open--;
      const left = (perClient.get(client) ?? 1) - 1;
      if (left) perClient.set(client, left);
      else perClient.delete(client);
      upstream.destroy();
    });
    upstream.on('upgrade', (res, remote, remoteHead) => {
      const reply = ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${res.headers['sec-websocket-accept']}`];
      if (protocols[0] === 'kairos') reply.push('Sec-WebSocket-Protocol: kairos');
      socket.write(`${reply.join('\r\n')}\r\n\r\n`);
      if (remoteHead.length) socket.write(remoteHead);
      if (head.length) remote.write(head);
      remote.on('error', () => socket.destroy());
      remote.on('close', () => socket.destroy());
      socket.on('close', () => remote.destroy());
      remote.pipe(socket);
      socket.pipe(remote);
    });
    upstream.on('response', () => refuse('502 Bad Gateway'));
    upstream.on('error', () => refuse('502 Bad Gateway'));
    upstream.end();
  };
}
