import { describe, expect, it, vi } from 'vitest';
import { ApiError, type Alert, type NewAlert } from '../packages/contract/src/client';
import { SYNC_KEY, syncAlerts } from './alertSync';
import { loadAlerts, newAlert, saveAlerts } from './alerts';

const URL = 'https://api.example';

function memory() {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

function server() {
  const alerts = new Map<string, Alert>();
  let n = 0;
  const client = {
    registerDevice: vi.fn(async () => ({ token: 't'.repeat(43) })),
    listAlerts: vi.fn(async () => [...alerts.values()]),
    createAlert: vi.fn(async (a: NewAlert) => {
      const alert = { ...a, id: `s${++n}` };
      alerts.set(alert.id, alert);
      return alert;
    }),
    deleteAlert: vi.fn(async (id: string) => void alerts.delete(id)),
  };
  return { alerts, client, connect: () => client };
}

const withAlert = () => {
  const store = memory();
  saveAlerts(store, 'BTCUSDT', [newAlert('BTCUSDT', 'above', 100, 1, 'a')]);
  return store;
};

describe('syncAlerts', () => {
  it('no registra el dispositivo sin alertas', async () => {
    const api = server();
    await syncAlerts(memory(), URL, api.connect);
    expect(api.client.registerDevice).not.toHaveBeenCalled();
  });

  it('registra una vez, no duplica y borra lo que se quita', async () => {
    const api = server();
    const store = withAlert();
    await syncAlerts(store, URL, api.connect);
    await syncAlerts(store, URL, api.connect);
    expect(api.client.registerDevice).toHaveBeenCalledTimes(1);
    expect(api.client.createAlert).toHaveBeenCalledTimes(1);
    expect(api.client.createAlert).toHaveBeenCalledWith({ provider: 'binance', symbol: 'BTCUSDT', direction: 'above', price: 100 });
    saveAlerts(store, 'BTCUSDT', []);
    await syncAlerts(store, URL, api.connect);
    expect(api.alerts.size).toBe(0);
  });

  it('apunta el disparo del servidor y lo retira', async () => {
    const api = server();
    const store = withAlert();
    await syncAlerts(store, URL, api.connect);
    api.alerts.get('s1')!.triggeredAt = 5;
    expect(await syncAlerts(store, URL, api.connect)).toMatchObject([{ id: 'a', firedAt: 5 }]);
    expect(loadAlerts(store, 'BTCUSDT')[0].firedAt).toBe(5);
    expect(api.alerts.size).toBe(0);
  });

  it('con la API caída no toca las alertas locales', async () => {
    const api = server();
    api.client.registerDevice.mockRejectedValue(new TypeError('sin red'));
    const store = withAlert();
    await expect(syncAlerts(store, URL, api.connect)).rejects.toThrow('sin red');
    expect(loadAlerts(store, 'BTCUSDT')[0].firedAt).toBeNull();
  });

  it('olvida un token rechazado', async () => {
    const api = server();
    const store = withAlert();
    await syncAlerts(store, URL, api.connect);
    api.client.listAlerts.mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'no'));
    await expect(syncAlerts(store, URL, api.connect)).rejects.toThrow();
    expect(store.getItem(SYNC_KEY)).toBeNull();
  });
});
