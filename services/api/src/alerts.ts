import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Alert, NewAlert } from '../../../packages/contract/src/client';
import { ServiceError, type Adapter } from './providers/common';
import { createLocalStorage, type AlertState, type AlertStorage, type StoredAlert } from './storage';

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

export interface AlertStoreOptions {
  /** Fichero JSON donde persistir; sin él, las alertas se pierden al reiniciar. */
  file?: string;
  /** Almacén compartido entre procesos; sustituye a `file`. */
  storage?: AlertStorage;
  now?: () => number;
  limits?: Partial<typeof DEFAULT_LIMITS>;
  /** Consultas diarias de las alertas por proveedor. */
  perDay?: Record<string, number>;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const publicAlert = ({ createdAt: _, ...alert }: StoredAlert): Alert => alert;

export function createAlertStore({ file, storage = createLocalStorage(file), now = Date.now, limits, perDay = {} }: AlertStoreOptions = {}) {
  const max = { ...DEFAULT_LIMITS, ...limits };
  const cache = new Map<string, { at: number; quote: ReturnType<Adapter['quote']> }>();
  let queue: Promise<unknown> = Promise.resolve();

  /** Lee, cambia y guarda; si otro proceso escribió entre medias, repite con lo nuevo. */
  const update = <T>(change: (state: AlertState) => { result: T; changed: boolean }): Promise<T> => {
    const run = async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { version, state } = await storage.read();
        const { result, changed } = change(state);
        if (!changed || (await storage.write(version, state))) return result;
      }
      throw new ServiceError('upstream_error', 'No se pudieron guardar las alertas');
    };
    const next = queue.then(run, run);
    queue = next;
    return next;
  };

  const alertsOf = (state: AlertState, authorization: string | null): StoredAlert[] => {
    const token = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(authorization ?? '')?.[1];
    const id = token && hash(token);
    const alerts = state.devices.find(([device]) => device === id)?.[1];
    if (!alerts) throw new ServiceError('unauthorized', 'Token de dispositivo no válido');
    return alerts;
  };

  /** Apunta en el cupo los símbolos que toca consultar y devuelve las cotizaciones utilizables. */
  const reserve = (alerts: StoredAlert[], adapters: ReadonlyMap<string, Adapter>) =>
    update((state) => {
      const today = Math.floor(now() / DAY_MS);
      if (today !== state.day) Object.assign(state, { day: today, used: {}, last: {} });
      const symbols = new Map(alerts.map((a) => [`${a.provider} ${a.symbol}`, a]));
      const due: { key: string; provider: string; symbol: string; adapter: Adapter; at: number }[] = [];
      let changed = false;
      for (const [key, { provider, symbol }] of symbols) {
        const adapter = adapters.get(provider);
        if (!adapter) continue;
        const rule = ALERT_QUERIES[provider] ?? { perDay: 0, everyMs: 0 };
        const hit = state.last[key];
        // Un fallo se reintenta antes: un corte pasajero no debe dejar el símbolo horas sin mirar.
        if (hit && now() - hit.at < (hit.failed ? Math.min(rule.everyMs, HOUR_MS / 4) : rule.everyMs)) {
          if (cache.get(key)?.at === hit.at) due.push({ key, provider, symbol, adapter, at: hit.at });
          continue;
        }
        const count = state.used[provider] ?? 0;
        if (count >= (perDay[provider] ?? rule.perDay)) continue;
        state.used[provider] = count + 1;
        state.last[key] = { at: now() };
        cache.delete(key);
        due.push({ key, provider, symbol, adapter, at: now() });
        changed = true;
      }
      return { result: due, changed };
    });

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
    if (!active.length) return;
    const results = new Map<string, { triggeredAt?: number; checkedAt?: number }>();
    const failed: { key: string; at: number }[] = [];
    await Promise.allSettled(
      (await reserve(active, adapters)).map(async ({ key, provider, symbol, adapter, at }) => {
        const entry = cache.get(key) ?? { at, quote: adapter.quote(symbol) };
        cache.set(key, entry);
        const quote = await entry.quote.catch((error: unknown) => {
          failed.push({ key, at });
          throw error;
        });
        const watching = active.filter((a) => a.provider === provider && a.symbol === symbol);
        const bars = await barsFor(provider, symbol, adapter, watching);
        for (const a of watching) {
          // Una respuesta guardada de antes de crear la alerta no vale para ella.
          if (entry.at < a.createdAt) continue;
          // Un cierre de días anteriores a la alerta no la dispara.
          if (quote.time < a.createdAt - DAY_MS) continue;
          // Una vela abierta antes de crear la alerta lleva precios que no cuentan.
          const since = (bars ?? []).filter((b) => b.time >= a.createdAt);
          const price = a.direction === 'above' ? Math.max(quote.price, ...since.map((b) => b.high)) : Math.min(quote.price, ...since.map((b) => b.low));
          const hit = a.direction === 'above' ? price >= a.price : price <= a.price;
          if (hit || bars) results.set(a.id, { ...(hit && { triggeredAt: now() }), ...(bars && { checkedAt: entry.at }) });
        }
      }),
    );
    if (!results.size && !failed.length) return;
    await update((state) => {
      for (const { key, at } of failed) if (state.last[key]?.at === at) state.last[key] = { at, failed: true };
      for (const [, list] of state.devices) {
        for (const a of list) if (a.triggeredAt === undefined) Object.assign(a, results.get(a.id));
      }
      return { result: undefined, changed: true };
    });
  };

  return {
    register(): Promise<{ token: string }> {
      const token = randomBytes(32).toString('base64url');
      return update((state) => {
        if (state.devices.length >= max.devices) {
          // Sitio para otro: sale el registro sin alertas más antiguo.
          const empty = state.devices.findIndex(([, alerts]) => !alerts.length);
          if (empty < 0) throw new ServiceError('quota_exceeded', 'No se admiten más dispositivos');
          state.devices.splice(empty, 1);
        }
        state.devices.push([hash(token), []]);
        return { result: { token }, changed: true };
      });
    },

    create(authorization: string | null, input: NewAlert): Promise<Alert> {
      const { provider, symbol, direction, price } = input;
      const alert = { id: randomUUID(), provider, symbol, direction, price, createdAt: now() };
      return update((state) => {
        const alerts = alertsOf(state, authorization);
        if (alerts.length >= max.perDevice) throw new ServiceError('quota_exceeded', `Máximo de ${max.perDevice} alertas`);
        const total = state.devices.reduce((sum, [, list]) => sum + list.length, 0);
        if (total >= max.total) throw new ServiceError('quota_exceeded', 'No se admiten más alertas');
        alerts.push(alert);
        return { result: publicAlert(alert), changed: true };
      });
    },

    remove(authorization: string | null, id: string): Promise<void> {
      return update((state) => {
        const alerts = alertsOf(state, authorization);
        const index = alerts.findIndex((a) => a.id === id);
        if (index < 0) throw new ServiceError('not_found', 'No existe esa alerta');
        alerts.splice(index, 1);
        return { result: undefined, changed: true };
      });
    },

    async list(authorization: string | null, adapters: ReadonlyMap<string, Adapter>): Promise<Alert[]> {
      await evaluate(alertsOf((await storage.read()).state, authorization), adapters);
      return alertsOf((await storage.read()).state, authorization).map(publicAlert);
    },

    /** Evalúa las alertas de todos los dispositivos, sin esperar a que las consulten. */
    async checkAll(adapters: ReadonlyMap<string, Adapter>): Promise<void> {
      await evaluate((await storage.read()).state.devices.flatMap(([, list]) => list), adapters);
    },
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
