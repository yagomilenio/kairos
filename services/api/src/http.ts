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

/** Solo cuentan las entradas que añadieron los proxies propios: las de la izquierda las escribe el cliente. */
function clientAddress({ remoteAddress, forwardedFor }: Incoming, hops: number): string {
  if (hops < 1) return remoteAddress;
  const chain = (forwardedFor ?? '').split(',').map((a) => a.trim()).filter(Boolean);
  return chain[chain.length - hops] ?? remoteAddress;
}

export function createHandler({ app, allow, origins, proxyHops = 0 }: HandlerOptions): (incoming: Incoming) => Promise<Response> {
  return async (incoming) => {
    const { method, path, origin } = incoming;
    const url = new URL(`http://localhost${path}`);
    let response: Response;
    if (method === 'OPTIONS') {
      response = new Response(null, {
        status: 204,
        headers: { 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type' },
      });
    } else if (url.pathname !== '/health' && !allow(clientAddress(incoming, proxyHops))) response = limited();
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
