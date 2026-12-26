import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createClient } from '../../../packages/contract/src/client';
import { createAlertStore } from './alerts';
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
