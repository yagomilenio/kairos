const DAY_MS = 86_400_000;
const FORBIDDEN_TTL_MS = 6 * 3_600_000;
const MAX_ENTRIES = 500;

interface Stored {
  status: number;
  body: string;
}

export interface ProviderFetchOptions {
  /** Consultas reales al proveedor por día UTC. */
  perDay: number;
  /** Cuánto se comparte una respuesta correcta; 0 no la guarda. */
  ttlMs: number;
  fetch?: typeof fetch;
  now?: () => number;
}

/**
 * `fetch` de un proveedor con caché compartida y presupuesto diario, ambos en memoria: al reiniciar
 * el proceso vuelven a cero. Un 403 se recuerda varias horas para no repetirlo.
 */
export function createProviderFetch({ perDay, ttlMs, fetch: inner, now = Date.now }: ProviderFetchOptions): typeof fetch {
  const cache = new Map<string, { until: number; value: Promise<Stored> }>();
  let day = 0;
  const used = new Map<string, number>();

  const reply = ({ status, body }: Stored) => new Response(body, { status, headers: { 'content-type': 'application/json' } });

  return async (input, init) => {
    const url = String(input);
    // una clave en cabecera no se ve en la URL: sin ella en el índice, dos usuarios compartirían respuesta y cupo
    const sent = new Headers(init?.headers);
    const header = sent.get('authorization') ?? sent.get('x-api-key') ?? sent.get('x-oanor-key') ?? '';
    const id = header ? `${url}\n${header}` : url;
    const hit = cache.get(id);
    if (hit && now() < hit.until) return reply(await hit.value);

    const today = Math.floor(now() / DAY_MS);
    if (today !== day) {
      day = today;
      used.clear();
    }
    // getJson traduce el 429 a `quota_exceeded`.
    // cada clave tiene su cupo: la de un usuario no gasta el de los demás
    const owner = header || (/[?&](?:apikey|api_key|api_token)=([^&]*)/.exec(url)?.[1] ?? '');
    const spent = used.get(owner) ?? 0;
    if (spent >= perDay) return reply({ status: 429, body: '{}' });
    used.set(owner, spent + 1);

    const value = (inner ?? fetch)(input, init).then(async (res) => ({ status: res.status, body: await res.text() }));
    // Mientras está en vuelo, las peticiones iguales esperan a esta.
    const entry = { until: Number.POSITIVE_INFINITY, value };
    cache.delete(id);
    cache.set(id, entry);
    if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);

    try {
      const stored = await value;
      const ttl = stored.status === 403 ? FORBIDDEN_TTL_MS : stored.status < 300 ? ttlMs : 0;
      entry.until = now() + ttl;
      return reply(stored);
    } catch (error) {
      entry.until = 0;
      throw error;
    }
  };
}
