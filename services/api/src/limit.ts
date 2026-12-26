import { ServiceError } from './providers/common';

const WINDOW_MS = 60_000;

/** Límite por cliente en ventanas fijas de un minuto. En memoria: cada instancia cuenta por separado. */
export function createLimiter(perMinute: number, now: () => number = Date.now): (client: string) => boolean {
  const hits = new Map<string, number>();
  let window = 0;
  return (client) => {
    const current = Math.floor(now() / WINDOW_MS);
    if (current !== window) {
      window = current;
      hits.clear();
    }
    const count = (hits.get(client) ?? 0) + 1;
    hits.set(client, count);
    return count <= perMinute;
  };
}

export function limited(): Response {
  const error = new ServiceError('quota_exceeded', 'Demasiadas peticiones, prueba en un minuto');
  return Response.json({ code: error.code, message: error.message }, { status: error.status, headers: { 'retry-after': '60' } });
}
