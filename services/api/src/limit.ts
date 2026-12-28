import { ServiceError } from './providers/common';

/** Límite por cliente en ventanas fijas, de un minuto si no se indica otra. En memoria: cada instancia cuenta por separado. */
export function createLimiter(max: number, now: () => number = Date.now, windowMs = 60_000): (client: string) => boolean {
  const hits = new Map<string, number>();
  let window = 0;
  return (client) => {
    const current = Math.floor(now() / windowMs);
    if (current !== window) {
      window = current;
      hits.clear();
    }
    const count = (hits.get(client) ?? 0) + 1;
    hits.set(client, count);
    return count <= max;
  };
}

export function limited(): Response {
  const error = new ServiceError('quota_exceeded', 'Demasiadas peticiones, prueba en un minuto');
  return Response.json({ code: error.code, message: error.message }, { status: error.status, headers: { 'retry-after': '60' } });
}
