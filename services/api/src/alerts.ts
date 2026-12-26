import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Alert, NewAlert } from '../../../packages/contract/src/client';
import { ServiceError, type Adapter } from './providers/common';

const MAX_DEVICES = 10_000;
const MAX_ALERTS = 50;
const DAY_MS = 86_400_000;

type StoredAlert = Alert & { createdAt: number };

export interface AlertStoreOptions {
  /** Fichero JSON donde persistir; sin él, las alertas se pierden al reiniciar. */
  file?: string;
  now?: () => number;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const publicAlert = ({ createdAt: _, ...alert }: StoredAlert): Alert => alert;

function load(file: string): Map<string, StoredAlert[]> {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map();
    throw error;
  }
  // Un fichero dañado detiene el arranque: seguir lo sobrescribiría.
  return new Map(JSON.parse(text) as [string, StoredAlert[]][]);
}

export function createAlertStore({ file, now = Date.now }: AlertStoreOptions = {}) {
  const devices = file ? load(file) : new Map<string, StoredAlert[]>();

  const save = () => {
    if (!file) return;
    writeFileSync(`${file}.tmp`, JSON.stringify([...devices]), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };

  const alertsOf = (authorization: string | null): StoredAlert[] => {
    const token = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(authorization ?? '')?.[1];
    const alerts = token ? devices.get(hash(token)) : undefined;
    if (!alerts) throw new ServiceError('unauthorized', 'Token de dispositivo no válido');
    return alerts;
  };

  /** Una consulta por símbolo, lo vigilen las alertas que lo vigilen. Un fallo del proveedor las deja activas. */
  const evaluate = async (alerts: StoredAlert[], adapters: ReadonlyMap<string, Adapter>) => {
    const active = alerts.filter((a) => a.triggeredAt === undefined);
    const quotes = new Map(active.map((a) => [`${a.provider} ${a.symbol}`, a]));
    let fired = false;
    await Promise.allSettled(
      [...quotes.values()].map(async ({ provider, symbol }) => {
        const quote = await adapters.get(provider)?.quote(symbol);
        if (!quote) return;
        for (const a of active) {
          if (a.provider !== provider || a.symbol !== symbol || a.triggeredAt !== undefined) continue;
          // Un cierre de días anteriores a la alerta no la dispara.
          if (quote.time < a.createdAt - DAY_MS) continue;
          if (a.direction === 'above' ? quote.price >= a.price : quote.price <= a.price) {
            a.triggeredAt = now();
            fired = true;
          }
        }
      }),
    );
    if (fired) save();
  };

  return {
    register(): { token: string } {
      if (devices.size >= MAX_DEVICES) throw new ServiceError('quota_exceeded', 'No se admiten más dispositivos');
      const token = randomBytes(32).toString('base64url');
      devices.set(hash(token), []);
      save();
      return { token };
    },

    create(authorization: string | null, input: NewAlert): Alert {
      const alerts = alertsOf(authorization);
      if (alerts.length >= MAX_ALERTS) throw new ServiceError('quota_exceeded', `Máximo de ${MAX_ALERTS} alertas`);
      const { provider, symbol, direction, price } = input;
      const alert = { id: randomUUID(), provider, symbol, direction, price, createdAt: now() };
      alerts.push(alert);
      save();
      return publicAlert(alert);
    },

    remove(authorization: string | null, id: string): void {
      const alerts = alertsOf(authorization);
      const index = alerts.findIndex((a) => a.id === id);
      if (index < 0) throw new ServiceError('not_found', 'No existe esa alerta');
      alerts.splice(index, 1);
      save();
    },

    async list(authorization: string | null, adapters: ReadonlyMap<string, Adapter>): Promise<Alert[]> {
      const alerts = alertsOf(authorization);
      await evaluate(alerts, adapters);
      return alerts.map(publicAlert);
    },

    /** Evalúa las alertas de todos los dispositivos, sin esperar a que las consulten. */
    checkAll: (adapters: ReadonlyMap<string, Adapter>): Promise<void> => evaluate([...devices.values()].flat(), adapters),
  };
}

export type AlertStore = ReturnType<typeof createAlertStore>;

/** Evaluación periódica; 0 la desactiva. Devuelve la función que la para. */
export function startAlertChecks(store: AlertStore, adapters: ReadonlyMap<string, Adapter>, seconds: number): () => void {
  if (seconds === 0) return () => {};
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await store.checkAll(adapters);
    } catch (error) {
      console.error('No se pudieron guardar las alertas', error);
    } finally {
      running = false;
    }
    // Entre un minuto y un día: protege el cupo y el límite de setInterval.
  }, Math.min(Math.max(seconds, 60), 86_400) * 1000);
  return () => clearInterval(timer);
}
