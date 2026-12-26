import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createClient } from '../../../packages/contract/src/client';
import { createAlertStore, startAlertChecks } from './alerts';
import { createApp } from './app';
import type { Adapter } from './providers/common';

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
    const tokens = [store.register().token, store.register().token];
    for (const token of tokens) store.create(`Bearer ${token}`, alert);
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

  it('corta por dispositivo y en total, y libera registros vacíos', () => {
    const store = createAlertStore({ limits: { devices: 2, perDevice: 2, total: 3 } });
    const [a, b] = [store.register().token, store.register().token].map((t) => `Bearer ${t}`);
    store.create(a!, alert);
    store.create(a!, alert);
    expect(() => store.create(a!, alert)).toThrow('Máximo de 2');
    store.create(b!, alert);
    expect(() => store.create(b!, alert)).toThrow('más alertas');
    expect(() => store.register()).toThrow('más dispositivos');
  });

  it('las alertas no pasan de su parte del cupo aunque se rote de símbolo', async () => {
    const eodhd = quoting('eodhd');
    const store = createAlertStore({ now: () => NOW, perDay: { eodhd: 2 } });
    const token = `Bearer ${store.register().token}`;
    for (const symbol of ['A', 'B', 'C', 'D']) {
      const { id } = store.create(token, { ...alert, provider: 'eodhd', symbol });
      await store.list(token, new Map([['eodhd', eodhd]]));
      store.remove(token, id);
    }
    expect(eodhd.quote).toHaveBeenCalledTimes(2);
  });

  it('no repite un símbolo antes de su intervalo ni dispara una alerta nueva con la respuesta guardada', async () => {
    let time = NOW;
    const eodhd = quoting('eodhd');
    const adapters = new Map([['eodhd', eodhd]]);
    const store = createAlertStore({ now: () => time });
    const token = `Bearer ${store.register().token}`;
    store.create(token, { ...alert, provider: 'eodhd', price: 200 });
    await store.list(token, adapters);
    time += 60_000;
    store.create(token, { ...alert, provider: 'eodhd' });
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
    const token = `Bearer ${store.register().token}`;
    store.create(token, { ...alert, provider: 'eodhd' });
    await store.list(token, adapters);
    time += 60_000;
    await store.list(token, adapters);
    expect(eodhd.quote).toHaveBeenCalledTimes(1);
    time += 15 * 60_000;
    expect((await store.list(token, adapters))[0]!.triggeredAt).toBe(time);
    expect(eodhd.quote).toHaveBeenCalledTimes(2);
  });
});
