import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createClient } from '../../../packages/contract/src/client';
import { createAlertStore, startAlertChecks } from './alerts';
import { createApp } from './app';
import type { Adapter } from './providers/common';
import { createLocalStorage } from './storage';

const NOW = Date.UTC(2026, 11, 26);

function setup(file?: string, quoteTime = NOW) {
  const binance: Adapter = { id: 'binance', search: vi.fn(), candles: vi.fn(), quote: vi.fn(async () => ({ price: 100, time: quoteTime })) };
  const app = createApp([binance], createAlertStore({ file, now: () => NOW }));
  const fetch: typeof globalThis.fetch = (input, init) => app(new Request(String(input), init));
  const client = (token?: string) => createClient({ baseUrl: 'http://api', token, fetch });
  return { binance, app, client };
}

const alert = { provider: 'binance', symbol: 'BTCUSDT', direction: 'above', price: 90 } as const;

describe('alertas del dispositivo', () => {
  it('crea, dispara al consultar y borra, a través del cliente tipado', async () => {
    const { client, binance } = setup();
    const api = client((await client().registerDevice()).token);
    const { id } = await api.createAlert(alert);
    await api.createAlert({ ...alert, direction: 'below' });
    const listed = await api.listAlerts();
    expect(listed.map((a) => a.triggeredAt)).toEqual([NOW, undefined]);
    expect(binance.quote).toHaveBeenCalledTimes(1);
    await api.deleteAlert(id);
    expect(await api.listAlerts()).toHaveLength(1);
  });

  it('no dispara con un precio anterior a la alerta', async () => {
    const { client } = setup(undefined, NOW - 3 * 86_400_000);
    const api = client((await client().registerDevice()).token);
    await api.createAlert(alert);
    expect((await api.listAlerts())[0]!.triggeredAt).toBeUndefined();
  });

  it('cada token ve solo lo suyo y sin token responde 401', async () => {
    const { client } = setup();
    const [a, b] = [await client().registerDevice(), await client().registerDevice()];
    const { id } = await client(a.token).createAlert(alert);
    expect(await client(b.token).listAlerts()).toEqual([]);
    await expect(client(b.token).deleteAlert(id)).rejects.toMatchObject({ status: 404 });
    await expect(client().listAlerts()).rejects.toMatchObject({ status: 401 });
  });

  it.each([{ ...alert, price: 0 }, { ...alert, direction: 'x' }, { ...alert, provider: 'otro' }, { ...alert, symbol: 'a b' }, null])(
    'rechaza %j',
    async (body) => {
      const { client, app } = setup();
      const { token } = await client().registerDevice();
      const res = await app(new Request('http://api/v1/alerts', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
      expect(res.status).toBe(400);
    },
  );

  it('persiste en fichero sin guardar el token', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'kairos-')), 'alerts.json');
    const first = setup(file);
    const { token } = await first.client().registerDevice();
    await first.client(token).createAlert(alert);
    expect(readFileSync(file, 'utf8')).not.toContain(token);
    expect(await setup(file).client(token).listAlerts()).toHaveLength(1);
  });
});

describe('evaluación periódica', () => {
  const adapter = () => ({ id: 'binance' as const, search: vi.fn(), candles: vi.fn(), quote: vi.fn(async () => ({ price: 100, time: NOW })) });

  it('dispara las de todos los dispositivos con una consulta por símbolo', async () => {
    const binance = adapter();
    const store = createAlertStore({ now: () => NOW });
    const tokens = [(await store.register()).token, (await store.register()).token];
    for (const token of tokens) await store.create(`Bearer ${token}`, alert);
    await store.checkAll(new Map([['binance', binance]]));
    expect(binance.quote).toHaveBeenCalledTimes(1);
    // Sin adaptadores al listar: lo disparado viene de checkAll.
    for (const token of tokens) expect((await store.list(`Bearer ${token}`, new Map()))[0]!.triggeredAt).toBe(NOW);
  });

  it('respeta el intervalo mínimo, se puede parar y 0 la desactiva', async () => {
    vi.useFakeTimers();
    try {
      const store = createAlertStore();
      const check = vi.spyOn(store, 'checkAll');
      startAlertChecks(store, new Map(), 0);
      const stop = startAlertChecks(store, new Map(), 1);
      await vi.advanceTimersByTimeAsync(59_000);
      expect(check).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(check).toHaveBeenCalledTimes(1);
      stop();
      await vi.advanceTimersByTimeAsync(120_000);
      expect(check).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('límites sin cuenta', () => {
  const quoting = (id: 'binance' | 'eodhd') => ({
    id,
    search: vi.fn(),
    candles: vi.fn(),
    quote: vi.fn(async () => ({ price: 100, time: NOW })),
  });

  it('corta por dispositivo y en total, y libera registros vacíos', async () => {
    const store = createAlertStore({ limits: { devices: 2, perDevice: 2, total: 3 } });
    const [a, b] = [(await store.register()).token, (await store.register()).token].map((t) => `Bearer ${t}`);
    await store.create(a!, alert);
    await store.create(a!, alert);
    await expect(store.create(a!, alert)).rejects.toThrow('Máximo de 2');
    await store.create(b!, alert);
    await expect(store.create(b!, alert)).rejects.toThrow('más alertas');
    await expect(store.register()).rejects.toThrow('más dispositivos');
  });

  it('las alertas no pasan de su parte del cupo aunque se rote de símbolo', async () => {
    const eodhd = quoting('eodhd');
    const store = createAlertStore({ now: () => NOW, perDay: { eodhd: 2 } });
    const token = `Bearer ${(await store.register()).token}`;
    for (const symbol of ['A', 'B', 'C', 'D']) {
      const { id } = await store.create(token, { ...alert, provider: 'eodhd', symbol });
      await store.list(token, new Map([['eodhd', eodhd]]));
      await store.remove(token, id);
    }
    expect(eodhd.quote).toHaveBeenCalledTimes(2);
  });

  it('no repite un símbolo antes de su intervalo ni dispara una alerta nueva con la respuesta guardada', async () => {
    let time = NOW;
    const eodhd = quoting('eodhd');
    const adapters = new Map([['eodhd', eodhd]]);
    const store = createAlertStore({ now: () => time });
    const token = `Bearer ${(await store.register()).token}`;
    await store.create(token, { ...alert, provider: 'eodhd', price: 200 });
    await store.list(token, adapters);
    time += 60_000;
    await store.create(token, { ...alert, provider: 'eodhd' });
    expect((await store.list(token, adapters))[1]!.triggeredAt).toBeUndefined();
    expect(eodhd.quote).toHaveBeenCalledTimes(1);
    time += 6 * 3_600_000;
    expect((await store.list(token, adapters))[1]!.triggeredAt).toBe(time);
  });

  it('reintenta a los 15 minutos una consulta que falló', async () => {
    let time = NOW;
    const eodhd = quoting('eodhd');
    vi.mocked(eodhd.quote).mockRejectedValueOnce(new Error('sin red'));
    const adapters = new Map([['eodhd', eodhd]]);
    const store = createAlertStore({ now: () => time });
    const token = `Bearer ${(await store.register()).token}`;
    await store.create(token, { ...alert, provider: 'eodhd' });
    await store.list(token, adapters);
    time += 60_000;
    await store.list(token, adapters);
    expect(eodhd.quote).toHaveBeenCalledTimes(1);
    time += 15 * 60_000;
    expect((await store.list(token, adapters))[0]!.triggeredAt).toBe(time);
    expect(eodhd.quote).toHaveBeenCalledTimes(2);
  });
});

describe('máximo y mínimo desde la última comprobación', () => {
  const MIN = 60_000;
  const bar = (time: number, low: number, high: number) => ({ time, open: 100, high, low, close: 100, volume: 1 });

  async function scenario(provider: 'binance' | 'twelvedata' = 'binance') {
    let time = NOW;
    const rows: ReturnType<typeof bar>[] = [];
    const adapter = {
      id: provider,
      search: vi.fn(),
      candles: vi.fn(async () => rows),
      quote: vi.fn(async () => ({ price: 100, time })),
    };
    const store = createAlertStore({ now: () => time });
    const auth = `Bearer ${(await store.register()).token}`;
    const adapters = new Map([[provider, adapter]]);
    const create = (direction: 'above' | 'below', price: number) =>
      store.create(auth, { provider, symbol: provider === 'binance' ? 'BTCUSDT' : 'AAPL', direction, price });
    return { rows, adapter, create, list: () => store.list(auth, adapters), advance: (ms: number) => (time += ms), now: () => time };
  }

  it('dispara un toque que ya no se ve en el último precio', async () => {
    const s = await scenario();
    await s.create('above', 110);
    await s.create('below', 90);
    s.advance(5 * MIN);
    s.rows.push(bar(NOW + MIN, 89, 111));
    expect((await s.list()).map((a) => a.triggeredAt)).toEqual([s.now(), s.now()]);
  });

  it('no cuenta una vela abierta antes de crear la alerta', async () => {
    const s = await scenario();
    s.advance(30_000);
    await s.create('above', 110);
    s.rows.push(bar(NOW, 100, 120));
    s.advance(MIN);
    expect((await s.list())[0]!.triggeredAt).toBeUndefined();
  });

  it('pide velas desde la última comprobación y la publica', async () => {
    const s = await scenario();
    await s.create('above', 110);
    s.advance(5 * MIN);
    expect((await s.list())[0]!.checkedAt).toBe(s.now());
    s.advance(2 * MIN);
    await s.list();
    expect(s.adapter.candles).toHaveBeenLastCalledWith({ symbol: 'BTCUSDT', interval: '1m', limit: 3 });
  });

  it('si fallan las velas evalúa el precio y no avanza la comprobación', async () => {
    const s = await scenario();
    await s.create('above', 110);
    await s.create('below', 100);
    s.adapter.candles.mockRejectedValue(new Error('corte'));
    const [a, b] = await s.list();
    expect(a!.checkedAt).toBeUndefined();
    expect(b!.triggeredAt).toBe(s.now());
  });

  it('en acciones no gasta consultas de velas', async () => {
    const s = await scenario('twelvedata');
    await s.create('above', 110);
    expect((await s.list())[0]!.checkedAt).toBe(s.now());
    expect(s.adapter.candles).not.toHaveBeenCalled();
  });
});

describe('almacén compartido', () => {
  const binance = () => ({ id: 'binance' as const, search: vi.fn(), candles: vi.fn(async () => []), quote: vi.fn(async () => ({ price: 100, time: NOW })) });

  it('dos procesos no se pisan al escribir a la vez', async () => {
    const storage = createLocalStorage();
    const [a, b] = [createAlertStore({ storage }), createAlertStore({ storage })];
    const tokens = await Promise.all([a.register(), b.register(), a.register(), b.register()]);
    for (const { token } of tokens) expect(await a.list(`Bearer ${token}`, new Map())).toEqual([]);
  });

  it('el cupo gastado y los disparos sobreviven a un reinicio', async () => {
    const storage = createLocalStorage();
    const adapter = binance();
    const adapters = new Map([['binance', adapter]]);
    const options = { storage, now: () => NOW, perDay: { binance: 1 } };
    const first = createAlertStore(options);
    const token = `Bearer ${(await first.register()).token}`;
    await first.create(token, alert);
    await first.checkAll(adapters);
    await first.create(token, { ...alert, symbol: 'ETHUSDT' });
    const second = createAlertStore(options);
    expect((await second.list(token, adapters)).map((a) => a.triggeredAt)).toEqual([NOW, undefined]);
    expect(adapter.quote).toHaveBeenCalledTimes(1);
  });
});
