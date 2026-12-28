import { limited } from './limit';

export type Env = Record<string, string | undefined>;

export function positiveInt(env: Env, name: string, fallback: number): number {
  const raw = env[name];
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`${name} debe ser un número entero`);
  return Number(raw);
}

/** Lista separada por comas. Sin configurar, ningún origen de navegador puede leer las respuestas. */
export function corsOrigins(env: Env, hasKeys: boolean): ReadonlySet<string> {
  const list = (env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  for (const origin of list) {
    if (origin === '*') {
      if (hasKeys) throw new Error('CORS_ORIGINS no admite * cuando hay claves de proveedor');
    } else if (!/^[a-z]+:\/\/[^/\s]+$/.test(origin)) {
      throw new Error(`CORS_ORIGINS: origen no válido (sin barra final): ${origin}`);
    }
  }
  return new Set(list);
}

export interface HandlerOptions {
  app: (request: Request) => Promise<Response>;
  allow: (client: string) => boolean;
  origins: ReadonlySet<string>;
  /** Proxies propios delante del servidor. Con 0 se ignora X-Forwarded-For. */
  proxyHops?: number;
  /** Límite aparte para registrar dispositivos: hay pocas plazas y son de todos. */
  allowDevice?: (client: string) => boolean;
}

export interface Incoming {
  method: string;
  path: string;
  remoteAddress: string;
  origin?: string;
  forwardedFor?: string;
  authorization?: string;
  body?: string;
}

/** En IPv6 un cliente suele tener un /64 entero: contar cada dirección no lo limitaría. */
function network(address: string): string {
  if (!address.includes(':')) return address;
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [head = '', tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(8 - left.length - right.length, 0)).fill('0'), ...right];
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/** Solo cuentan las entradas que añadieron los proxies propios: las de la izquierda las escribe el cliente. */
export function clientAddress({ remoteAddress, forwardedFor }: Pick<Incoming, 'remoteAddress' | 'forwardedFor'>, hops: number): string {
  const chain = (forwardedFor ?? '').split(',').map((a) => a.trim()).filter(Boolean);
  return network((hops > 0 ? chain[chain.length - hops] : undefined) ?? remoteAddress);
}

export function createHandler({ app, allow, allowDevice = () => true, origins, proxyHops = 0 }: HandlerOptions): (incoming: Incoming) => Promise<Response> {
  return async (incoming) => {
    const { method, path, origin } = incoming;
    const url = new URL(`http://localhost${path}`);
    let response: Response;
    if (method === 'OPTIONS') {
      response = new Response(null, {
        status: 204,
        // x-api-token ya no se usa, pero las apps instaladas aún pueden enviarlo
        headers: { 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type, x-api-token' },
      });
    } else if (url.pathname !== '/health' && !allow(clientAddress(incoming, proxyHops))) response = limited();
    else if (method === 'POST' && url.pathname === '/v1/devices' && !allowDevice(clientAddress(incoming, proxyHops))) response = limited();
    else {
      const headers: Record<string, string> = incoming.authorization ? { authorization: incoming.authorization } : {};
      response = await app(new Request(url, { method, headers, body: method === 'POST' ? incoming.body : undefined }));
    }

    const headers = new Headers(response.headers);
    headers.set('vary', 'Origin');
    if (origins.has('*')) headers.set('access-control-allow-origin', '*');
    else if (origin && origins.has(origin)) headers.set('access-control-allow-origin', origin);
    return new Response(response.body, { status: response.status, headers });
  };
}
