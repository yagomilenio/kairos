import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Alert, NewAlert } from '../../../packages/contract/src/client';
import { ServiceError, type Adapter } from './providers/common';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** Máximo de velas por consulta: unas 16 horas sin mirar. */
const MAX_BARS = 1000;

/** Topes conservadores: registrar un dispositivo no requiere cuenta. */
export const DEFAULT_LIMITS = { devices: 100, perDevice: 20, total: 200 };

/** Parte del cupo diario que pueden gastar las alertas, y cada cuánto se repite un símbolo como mínimo. */
export const ALERT_QUERIES: Record<string, { perDay: number; everyMs: number }> = {
  binance: { perDay: 20_000, everyMs: 0 },
  coingecko: { perDay: 100, everyMs: HOUR_MS / 4 },
  twelvedata: { perDay: 200, everyMs: HOUR_MS / 4 },
  eodhd: { perDay: 6, everyMs: 6 * HOUR_MS },
  alphavantage: { perDay: 5, everyMs: 12 * HOUR_MS },
};

type StoredAlert = Alert & { createdAt: number };

export interface AlertStoreOptions {
  /** Fichero JSON donde persistir; sin él, las alertas se pierden al reiniciar. */
  file?: string;
  now?: () => number;
  limits?: Partial<typeof DEFAULT_LIMITS>;
  /** Consultas diarias de las alertas por proveedor. */
  perDay?: Record<string, number>;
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

export function createAlertStore({ file, now = Date.now, limits, perDay = {} }: AlertStoreOptions = {}) {
  const devices = file ? load(file) : new Map<string, StoredAlert[]>();
  const max = { ...DEFAULT_LIMITS, ...limits };
  // En memoria, como el presupuesto de los proveedores: al reiniciar vuelven a cero.
  const last = new Map<string, { at: number; quote: ReturnType<Adapter['quote']>; failed?: boolean }>();
  const used = new Map<string, number>();
  let day = 0;

  /** La última cotización si es reciente; si toca pedirla y queda presupuesto, una nueva. */
  const quoteFor = (provider: string, symbol: string, adapter: Adapter) => {
    const key = `${provider} ${symbol}`;
    const rule = ALERT_QUERIES[provider] ?? { perDay: 0, everyMs: 0 };
    const hit = last.get(key);
    // Un fallo se reintenta antes: un corte pasajero no debe dejar el símbolo horas sin mirar.
    if (hit && now() - hit.at < (hit.failed ? Math.min(rule.everyMs, HOUR_MS / 4) : rule.everyMs)) return hit;
    const today = Math.floor(now() / DAY_MS);
    if (today !== day) {
      day = today;
      used.clear();
      last.clear();
    }
    const count = used.get(provider) ?? 0;
    if (count >= (perDay[provider] ?? rule.perDay)) return undefined;
    used.set(provider, count + 1);
    const entry: NonNullable<typeof hit> = { at: now(), quote: adapter.quote(symbol) };
    entry.quote.catch(() => (entry.failed = true));
    last.set(key, entry);
    return entry;
  };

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

  /**
   * Velas de 1 minuto desde la comprobación más antigua pendiente: un toque entre dos consultas no se ve
   * en el último precio. Solo Binance: en los demás gastarían cupo diario. `null` si fallan.
   */
  const barsFor = async (provider: string, symbol: string, adapter: Adapter, alerts: StoredAlert[]) => {
    if (provider !== 'binance') return [];
    const since = Math.min(...alerts.map((a) => a.checkedAt ?? a.createdAt));
    const limit = Math.min(Math.floor(now() / MINUTE_MS) - Math.floor(since / MINUTE_MS) + 1, MAX_BARS);
    try {
      return await adapter.candles({ symbol, interval: '1m', limit });
    } catch {
      return null;
    }
  };

  /** Una consulta por símbolo, lo vigilen las alertas que lo vigilen. Un fallo del proveedor las deja activas. */
  const evaluate = async (alerts: StoredAlert[], adapters: ReadonlyMap<string, Adapter>) => {
    const active = alerts.filter((a) => a.triggeredAt === undefined);
    const quotes = new Map(active.map((a) => [`${a.provider} ${a.symbol}`, a]));
    let changed = false;
    await Promise.allSettled(
      [...quotes.values()].map(async ({ provider, symbol }) => {
        const adapter = adapters.get(provider);
        const entry = adapter && quoteFor(provider, symbol, adapter);
        if (!entry) return;
        const quote = await entry.quote;
        const watching = active.filter((a) => a.provider === provider && a.symbol === symbol);
        const bars = await barsFor(provider, symbol, adapter, watching);
        for (const a of watching) {
          if (a.triggeredAt !== undefined) continue;
          // Una respuesta guardada de antes de crear la alerta no vale para ella.
          if (entry.at < a.createdAt) continue;
          // Un cierre de días anteriores a la alerta no la dispara.
          if (quote.time < a.createdAt - DAY_MS) continue;
          // Una vela abierta antes de crear la alerta lleva precios que no cuentan.
          const since = (bars ?? []).filter((b) => b.time >= a.createdAt);
          const price = a.direction === 'above' ? Math.max(quote.price, ...since.map((b) => b.high)) : Math.min(quote.price, ...since.map((b) => b.low));
          if (a.direction === 'above' ? price >= a.price : price <= a.price) a.triggeredAt = now();
          if (bars) a.checkedAt = entry.at;
          changed ||= bars !== null || a.triggeredAt !== undefined;
        }
      }),
    );
    if (changed) save();
  };

  return {
    register(): { token: string } {
      if (devices.size >= max.devices) {
        // Sitio para otro: sale el registro sin alertas más antiguo.
        const empty = [...devices].find(([, alerts]) => !alerts.length);
        if (!empty) throw new ServiceError('quota_exceeded', 'No se admiten más dispositivos');
        devices.delete(empty[0]);
      }
      const token = randomBytes(32).toString('base64url');
      devices.set(hash(token), []);
      save();
      return { token };
    },

    create(authorization: string | null, input: NewAlert): Alert {
      const alerts = alertsOf(authorization);
      if (alerts.length >= max.perDevice) throw new ServiceError('quota_exceeded', `Máximo de ${max.perDevice} alertas`);
      const total = [...devices.values()].reduce((sum, list) => sum + list.length, 0);
      if (total >= max.total) throw new ServiceError('quota_exceeded', 'No se admiten más alertas');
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
