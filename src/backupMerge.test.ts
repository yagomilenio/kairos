import { describe, expect, it } from 'vitest';
import type { Snapshot } from './backup';
import { syncWithDrive, type DriveClient } from './drive';
import { saveSettingsTracked } from './backup';
import { loadSettings, type Settings } from './settings';

const device = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const drive = () => {
  let file: Snapshot | null = null;
  const client: DriveClient = {
    read: async () => (file ? { id: 'f', data: structuredClone(file) } : null),
    write: async (_id, snap) => ((file = structuredClone(snap)), 'f'),
    remove: async () => {},
  };
  return { client, get: () => file!, set: (s: Snapshot) => void (file = structuredClone(s)) };
};
type Store = ReturnType<typeof device>;
const edit = (s: Store, at: number, f: (v: Settings) => Partial<Settings>) => {
  const v = loadSettings(s);
  saveSettingsTracked(s, { ...v, ...f(v) }, at);
};
const add = (sym: string) => (v: Settings) => ({ watchlist: [...v.watchlist, sym] });
const drop = (sym: string) => (v: Settings) => ({ watchlist: v.watchlist.filter((x) => x !== sym) });
const rsi = (v: Settings) => ({ indicators: { ...v.indicators, rsi: true } });

async function pair() {
  const d = drive();
  const a = device();
  const b = device();
  edit(a, 1, add('XRPUSDT'));
  await syncWithDrive(a, d.client, 2);
  await syncWithDrive(b, d.client, 3);
  return { d, a, b };
}

describe('sincronizar ajustes entre dos dispositivos', () => {
  it('conserva el valor añadido en uno y el indicador cambiado después en el otro', async () => {
    const { d, a, b } = await pair();
    edit(a, 10, add('ADAUSDT'));
    edit(b, 20, rsi);
    await syncWithDrive(a, d.client, 30);
    await syncWithDrive(b, d.client, 31);
    await syncWithDrive(a, d.client, 32);
    for (const s of [a, b]) {
      expect(loadSettings(s).watchlist).toContain('ADAUSDT');
      expect(loadSettings(s).indicators.rsi).toBe(true);
    }
  });

  it('un valor borrado no reaparece', async () => {
    const { d, a, b } = await pair();
    edit(a, 10, drop('XRPUSDT'));
    edit(b, 20, rsi);
    await syncWithDrive(a, d.client, 30);
    await syncWithDrive(b, d.client, 31);
    await syncWithDrive(a, d.client, 32);
    for (const s of [a, b]) expect(loadSettings(s).watchlist).not.toContain('XRPUSDT');
  });

  it('un alta pisada por una subida simultánea no se toma por un borrado', async () => {
    const { d, a } = await pair();
    const stale = d.get();
    edit(a, 10, add('ADAUSDT'));
    await syncWithDrive(a, d.client, 30);
    d.set(stale);
    await syncWithDrive(a, d.client, 40);
    expect(loadSettings(a).watchlist).toContain('ADAUSDT');
  });
});
