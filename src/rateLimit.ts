import { tr } from './i18n';
/**
 * Límite de consultas de la fuente de acciones, compartido por todas las gráficas.
 * El cupo por minuto se restaura al empezar cada minuto y el diario a las 00:00 UTC:
 * https://support.twelvedata.com/en/articles/5615854-credits
 */
import { countRequest, DAILY_QUOTA, usedToday } from './quota';

/** «widgets»: lo que queda del día está reservado para los widgets y las alertas. */
export type LimitKind = 'minute' | 'day' | 'widgets';

export interface Limit {
  kind: LimitKind;
  /** Momento (ms) a partir del cual se puede volver a consultar. */
  until: number;
  /** Clave que agotó el cupo: otra clave tiene el suyo. */
  key: string;
}

/** Margen por si el reloj del navegador va algo adelantado. */
const MARGIN_MS = 2000;

/**
 * La documentación da el 429 para los dos casos; solo el texto del mensaje los separa
 * («for the day»). Es comportamiento observado, no documentado: si no aparece, se trata como por minuto.
 */
export function limitKind(message: string | undefined): LimitKind {
  return /for the day/i.test(message ?? '') ? 'day' : 'minute';
}

export function resetAt(kind: LimitKind, now: number): number {
  const span = kind === 'minute' ? 60_000 : 86_400_000;
  return (Math.floor(now / span) + 1) * span + MARGIN_MS;
}

export function limitMessage(limit: Limit, now: number): string {
  if (limit.kind === 'widgets')
    return tr('No se puede cargar: el cupo que queda hoy es para tus widgets y alertas. Si reduces su frecuencia o sus acciones, podrás verla', 'Cannot load: the quota left today is for your widgets and alerts. Lower their frequency or number of stocks to view it');
  if (limit.kind === 'day') return tr('Has alcanzado el límite de hoy. Vuelve a intentarlo mañana', 'You have reached today\'s limit. Try again tomorrow');
  const s = Math.max(1, Math.ceil((limit.until - now) / 1000));
  return tr(`Demasiadas consultas seguidas. Reintentando en ${s} s`, `Too many requests in a row. Retrying in ${s} s`);
}

export class RateLimitError extends Error {
  constructor(readonly limit: Limit) {
    super(limitMessage(limit, Date.now()));
    this.name = 'RateLimitError';
  }
}

let reserved: ((used: number) => Promise<number>) | null = null;

/** En Android dice cuántas consultas del día hay que dejar libres. */
export function setReserve(source: typeof reserved): void {
  reserved = source;
}

let current: Limit | null = null;
const listeners = new Set<() => void>();

export const getLimit = (): Limit | null => current;

export function setLimit(next: Limit | null): void {
  if (current === next) return;
  current = next;
  for (const l of listeners) l();
}

export function subscribeLimit(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(id);
      reject(signal?.reason);
    };
    const id = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Ejecuta las consultas de una en una. Ante el límite por minuto espera al reinicio y repite la misma,
 * de modo que el resto de gráficas aguardan detrás sin reintentar por su cuenta.
 * Ante el límite diario falla sin tocar la red hasta que se restaura el cupo.
 * `request` devuelve `{ limited }` si la respuesta fue un 429.
 */
export function withLimit<T>(
  key: string,
  request: () => Promise<{ value: T } | { limited: LimitKind }>,
  signal?: AbortSignal,
): Promise<T> {
  const run = async (): Promise<T> => {
    for (;;) {
      signal?.throwIfAborted();
      // la reserva se vuelve a mirar en cada consulta: cambia al editar los widgets
      if (current && current.key === key && current.kind !== 'widgets') {
        const wait = current.until - Date.now();
        if (wait > 0) {
          if (current.kind === 'day') throw new RateLimitError(current);
          await sleep(wait, signal);
        }
      }
      if (reserved && typeof localStorage !== 'undefined') {
        const used = usedToday(localStorage, Date.now());
        const keep = await reserved(used).catch(() => 0);
        if (keep > 0 && used >= DAILY_QUOTA - keep) {
          const limit: Limit = { kind: 'widgets', until: resetAt('widgets', Date.now()), key };
          setLimit(limit);
          throw new RateLimitError(limit);
        }
      }
      if (typeof localStorage !== 'undefined') countRequest(localStorage, Date.now());
      const result = await request();
      if ('value' in result) {
        setLimit(null);
        return result.value;
      }
      setLimit({ kind: result.limited, until: resetAt(result.limited, Date.now()), key });
    }
  };
  const turn = queue.then(run, run);
  queue = turn.catch(() => {});
  // Quien cancela no tiene que esperar a que le llegue el turno.
  if (!signal) return turn;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    turn.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    if (signal.aborted) onAbort();
  });
}

/** El aviso es de la clave en uso y caduca al restaurarse el cupo, haya o no reintento. */
export function limitVisible(limit: Limit, key: string, now: number): boolean {
  return limit.key === key && now < limit.until;
}
