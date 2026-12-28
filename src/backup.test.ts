import { describe, expect, it, vi } from 'vitest';
import {
  applySnapshot,
  buildSnapshot,
  mergeSnapshots,
  mergeWithRemote, saveSyncBase,
  onSnapshotApplied,
  saveFailed,
  parseSnapshot,
  saveDrawingsTracked,
  saveSettingsTracked,
  touchDrawings,
  touchSettings,
  type Snapshot,
} from './backup';
import { loadDrawings, newDrawing, saveDrawings, type KV } from './drawings';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings';

const mem = (): KV => {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  version: 1,
  settings: { updatedAt: 0, value: DEFAULT_SETTINGS },
  drawings: {},
  ...over,
});

const line = () => newDrawing('hline', [{ t: 1, p: 1 }]);

describe('backup: foto local', () => {
  it('un dispositivo sin tocar lleva marca 0 y no pisa lo remoto', () => {
    const local = buildSnapshot(mem(), 1000);
    expect(local.settings.updatedAt).toBe(0);
    expect(local.drawings).toEqual({});
    const remote = snap({ settings: { updatedAt: 500, value: { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' } } });
    expect(mergeSnapshots(local, remote).settings.value.symbol).toBe('ETHUSDT');
  });

  it('adopta datos antiguos sin marca con la hora actual y la conserva', () => {
    const s = mem();
    saveDrawings(s, 'BTCUSDT', [line()]);
    saveSettings(s, { ...DEFAULT_SETTINGS, watchlist: ['ETHUSDT'] });
    const a = buildSnapshot(s, 1000);
    expect(a.drawings.BTCUSDT.updatedAt).toBe(1000);
    expect(a.settings.updatedAt).toBe(1000);
    const b = buildSnapshot(s, 9999);
    expect(b.drawings.BTCUSDT.updatedAt).toBe(1000);
    expect(b.settings.updatedAt).toBe(1000);
  });

  it('touchSettings y touchDrawings actualizan las marcas', () => {
    const s = mem();
    saveSettings(s, { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' });
    touchSettings(s, 5000);
    saveDrawings(s, 'ETHUSDT', [line()]);
    touchDrawings(s, 'ethusdt', 6000);
    const a = buildSnapshot(s, 9999);
    expect(a.settings.updatedAt).toBe(5000);
    expect(a.drawings.ETHUSDT.updatedAt).toBe(6000);
  });
});

describe('backup: fusión', () => {
  it('vaciar un símbolo deja un borrado que gana a lo remoto más viejo', () => {
    const s = mem();
    const d = line();
    saveDrawings(s, 'BTCUSDT', [d]);
    touchDrawings(s, 'BTCUSDT', 1500);
    saveDrawings(s, 'BTCUSDT', []);
    touchDrawings(s, 'BTCUSDT', 2000);
    const local = buildSnapshot(s, 3000);
    expect(local.drawings.BTCUSDT).toEqual({ updatedAt: 2000, value: [] });
    const remote = snap({ drawings: { BTCUSDT: { updatedAt: 1000, value: [d] } } });
    expect(mergeSnapshots(local, remote).drawings.BTCUSDT.value).toEqual([]);
  });

  it('gana el más reciente por símbolo y en empate el local', () => {
    const l1 = line();
    const r1 = line();
    const l2 = line();
    const r2 = line();
    const local = snap({
      drawings: { BTCUSDT: { updatedAt: 100, value: [l1] }, ETHUSDT: { updatedAt: 50, value: [l2] } },
    });
    const remote = snap({
      drawings: {
        BTCUSDT: { updatedAt: 100, value: [r1] },
        ETHUSDT: { updatedAt: 60, value: [r2] },
        SOLUSDT: { updatedAt: 10, value: [r2] },
      },
    });
    const m = mergeSnapshots(local, remote);
    expect(m.drawings.BTCUSDT.value).toEqual([l1]);
    expect(m.drawings.ETHUSDT.value).toEqual([r2]);
    expect(m.drawings.SOLUSDT.value).toEqual([r2]);
  });
});

describe('backup: fusión, casos adicionales', () => {
  it('un borrado remoto más nuevo gana a datos locales más viejos', () => {
    const local = snap({ drawings: { BTCUSDT: { updatedAt: 100, value: [line()] } } });
    const remote = snap({ drawings: { BTCUSDT: { updatedAt: 200, value: [] } } });
    expect(mergeSnapshots(local, remote).drawings.BTCUSDT).toEqual({ updatedAt: 200, value: [] });
  });

  it('conserva los símbolos que solo existen en local', () => {
    const d = line();
    const local = snap({ drawings: { ETHUSDT: { updatedAt: 10, value: [d] } } });
    const m = mergeSnapshots(local, snap());
    expect(m.drawings.ETHUSDT).toEqual({ updatedAt: 10, value: [d] });
  });

  it('ajustes: gana el más reciente y en empate el local', () => {
    const a = { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' };
    const b = { ...DEFAULT_SETTINGS, symbol: 'SOLUSDT' };
    const mk = (t: number, v: typeof a) => snap({ settings: { updatedAt: t, value: v } });
    expect(mergeSnapshots(mk(5, a), mk(9, b)).settings.value.symbol).toBe('SOLUSDT');
    expect(mergeSnapshots(mk(9, a), mk(5, b)).settings.value.symbol).toBe('ETHUSDT');
    expect(mergeSnapshots(mk(7, a), mk(7, b)).settings.value.symbol).toBe('ETHUSDT');
  });

  it('aplicar un borrado vacía los dibujos locales y conserva la marca', () => {
    const s = mem();
    saveDrawings(s, 'BTCUSDT', [line()]);
    applySnapshot(s, snap({ drawings: { BTCUSDT: { updatedAt: 200, value: [] } } }));
    expect(loadDrawings(s, 'BTCUSDT')).toEqual([]);
    expect(buildSnapshot(s, 9999).drawings.BTCUSDT).toEqual({ updatedAt: 200, value: [] });
  });
});

describe('backup: guardado con marca', () => {
  it('guardar lo mismo que ya hay no avanza la marca (recarga de la página)', () => {
    const s = mem();
    expect(saveSettingsTracked(s, DEFAULT_SETTINGS, 1000)).toBe(false);
    expect(buildSnapshot(s, 2000).settings.updatedAt).toBe(0);
    const v = { ...DEFAULT_SETTINGS, watchlist: ['ETHUSDT'] };
    expect(saveSettingsTracked(s, v, 3000)).toBe(true);
    expect(saveSettingsTracked(s, v, 4000)).toBe(false);
    expect(buildSnapshot(s, 9999).settings.updatedAt).toBe(3000);
  });

  it('dibujos: solo marca si cambian y vaciar deja un borrado con marca', () => {
    const s = mem();
    const d = line();
    expect(saveDrawingsTracked(s, 'btcusdt', [], 100)).toBe(false);
    expect(saveDrawingsTracked(s, 'btcusdt', [d], 200)).toBe(true);
    expect(saveDrawingsTracked(s, 'btcusdt', [d], 300)).toBe(false);
    expect(saveDrawingsTracked(s, 'btcusdt', [], 400)).toBe(true);
    expect(loadDrawings(s, 'BTCUSDT')).toEqual([]);
    expect(buildSnapshot(s, 9999).drawings.BTCUSDT).toEqual({ updatedAt: 400, value: [] });
  });
});

describe('backup: navegar no es editar', () => {
  it('cambiar de símbolo o intervalo se guarda sin avanzar la marca', () => {
    const s = mem();
    const v = { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT', interval: '1d' as const };
    expect(saveSettingsTracked(s, v, 1000)).toBe(false);
    expect(loadSettings(s).symbol).toBe('ETHUSDT');
    expect(loadSettings(s).interval).toBe('1d');
    expect(buildSnapshot(s, 2000).settings.updatedAt).toBe(0);
  });

  it('navegar en B no borra el favorito añadido en A', () => {
    const a = mem();
    const b = mem();
    saveSettingsTracked(a, { ...DEFAULT_SETTINGS, watchlist: [...DEFAULT_SETTINGS.watchlist, 'ADAUSDT'] }, 100);
    saveSettingsTracked(b, { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' }, 200);
    applySnapshot(b, mergeWithRemote(b, 400, [buildSnapshot(a, 300)]));
    expect(loadSettings(b).watchlist).toContain('ADAUSDT');
  });
});

describe('backup: validación de lo remoto', () => {
  it('rechaza lo que no es un snapshot de esta versión', () => {
    expect(parseSnapshot('x')).toBeNull();
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot({ version: 2, settings: { updatedAt: 1, value: {} } })).toBeNull();
    expect(parseSnapshot({ version: 1, settings: { updatedAt: 'ayer', value: {} } })).toBeNull();
  });

  it('limpia símbolos, dibujos y ajustes inválidos', () => {
    const good = line();
    const p = parseSnapshot({
      version: 1,
      settings: { updatedAt: 1, value: { symbol: '  ethusdt ', interval: '99x' } },
      drawings: {
        btcusdt: { updatedAt: 5, value: [good, { id: 1 }] },
        '!!': { updatedAt: 1, value: [] },
        ETHUSDT: { updatedAt: -3, value: [] },
      },
    });
    expect(p).not.toBeNull();
    expect(p!.settings.value.symbol).toBe('ETHUSDT');
    expect(p!.settings.value.interval).toBe('1h');
    expect(Object.keys(p!.drawings)).toEqual(['BTCUSDT']);
    expect(p!.drawings.BTCUSDT.value).toEqual([good]);
  });
});

describe('backup: aplicar', () => {
  it('applySnapshot y buildSnapshot hacen ida y vuelta', () => {
    const d = line();
    const s = mem();
    applySnapshot(
      s,
      snap({
        settings: { updatedAt: 700, value: { ...DEFAULT_SETTINGS, symbol: 'SOLUSDT' } },
        drawings: { ETHUSDT: { updatedAt: 800, value: [d] } },
      }),
    );
    expect(loadSettings(s).symbol).toBe('SOLUSDT');
    expect(loadDrawings(s, 'ETHUSDT')).toEqual([d]);
    const back = buildSnapshot(s, 9999);
    expect(back.settings.updatedAt).toBe(700);
    expect(back.drawings.ETHUSDT).toEqual({ updatedAt: 800, value: [d] });
  });

  it('tras aplicar lo remoto, releer y guardar (efecto de la UI) no avanza la marca', () => {
    const s = mem();
    const remote = {
      ...DEFAULT_SETTINGS,
      symbol: 'SOLUSDT',
      watchlist: ['SOLUSDT', 'BTCUSDT'],
      indicators: { ...DEFAULT_SETTINGS.indicators, ema50: !DEFAULT_SETTINGS.indicators.ema50 },
    };
    applySnapshot(s, snap({ settings: { updatedAt: 700, value: remote } }));
    const reloaded = loadSettings(s);
    expect(saveSettingsTracked(s, reloaded, 5000)).toBe(false);
    expect(buildSnapshot(s, 9999).settings.updatedAt).toBe(700);
  });
});

describe('onSnapshotApplied', () => {
  it('avisa tras aplicar, con los datos ya escritos, hasta darse de baja', () => {
    const s = mem();
    const seen: string[] = [];
    const off = onSnapshotApplied(() => seen.push(loadSettings(s).watchlist.join()));
    const remote = snap({ settings: { updatedAt: 5, value: { ...DEFAULT_SETTINGS, watchlist: ['ETHUSDT'] } } });
    applySnapshot(s, remote);
    off();
    applySnapshot(s, remote);
    expect(seen).toEqual(['ETHUSDT']);
  });

  it('aplicar lo remoto no cambia el símbolo ni el intervalo abiertos', () => {
    const s = mem();
    saveSettings(s, { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT', interval: '1d' });
    applySnapshot(s, snap({ settings: { updatedAt: 5, value: { ...DEFAULT_SETTINGS, symbol: 'SOLUSDT' } } }));
    expect(loadSettings(s)).toMatchObject({ symbol: 'ETHUSDT', interval: '1d' });
  });
});

describe('backup: escritura local fallida', () => {
  const flaky = () => {
    const s = mem();
    let full = false;
    const kv: KV = {
      ...s,
      setItem: (k, v) => {
        // la clave de marcas es pequeña y aún cabe
        if (full && k !== 'kairos:sync-meta') throw new Error('QuotaExceededError');
        s.setItem(k, v);
      },
    };
    return { kv, fill: () => void (full = true) };
  };

  it('guardar sin poder escribir no avanza las marcas', () => {
    const { kv, fill } = flaky();
    const d = line();
    saveDrawingsTracked(kv, 'BTCUSDT', [d], 100);
    saveSettingsTracked(kv, { ...DEFAULT_SETTINGS, watchlist: ['ETHUSDT'] }, 100);
    fill();
    expect(saveDrawingsTracked(kv, 'BTCUSDT', [d, line()], 500)).toBe(false);
    expect(saveSettingsTracked(kv, { ...DEFAULT_SETTINGS, watchlist: ['SOLUSDT'] }, 500)).toBe(false);
    const after = buildSnapshot(kv, 900);
    expect(after.drawings.BTCUSDT).toEqual({ updatedAt: 100, value: [d] });
    expect(after.settings.updatedAt).toBe(100);
  });

  it('avisa mientras quede algo sin guardar', () => {
    const { kv, fill } = flaky();
    fill();
    saveDrawingsTracked(kv, 'ADAUSDT', [line()], 100);
    expect(saveFailed()).toBe(true);
    saveSettingsTracked(mem(), DEFAULT_SETTINGS, 200);
    expect(saveFailed()).toBe(true);
  });

  it('retira el aviso al volver a lo que ya estaba guardado', async () => {
    vi.resetModules(); // los fallos pendientes son globales: hace falta un módulo limpio
    const backup = await import('./backup');
    const { kv, fill } = flaky();
    const d = line();
    backup.saveDrawingsTracked(kv, 'DOTUSDT', [d], 100);
    fill();
    backup.saveDrawingsTracked(kv, 'DOTUSDT', [d, line()], 200);
    const before = backup.saveFailed();
    expect(backup.saveDrawingsTracked(kv, 'DOTUSDT', [d], 300)).toBe(false);
    expect([before, backup.saveFailed()]).toEqual([true, false]);
  });

  it('aplicar lo remoto sin poder escribir no deja lo viejo ganando a Drive', () => {
    const { kv, fill } = flaky();
    saveDrawingsTracked(kv, 'BTCUSDT', [line()], 100);
    saveSettingsTracked(kv, { ...DEFAULT_SETTINGS, watchlist: ['ETHUSDT'] }, 100);
    saveSyncBase(kv, 'f', { updatedAt: 100, value: { ...DEFAULT_SETTINGS, watchlist: ['ETHUSDT'] } });
    const remote = snap({
      settings: { updatedAt: 200, value: { ...DEFAULT_SETTINGS, watchlist: ['SOLUSDT'] } },
      drawings: { BTCUSDT: { updatedAt: 200, value: [line()] } },
    });
    fill();
    applySnapshot(kv, remote);
    const merged = mergeWithRemote(kv, 900, [remote], 'f');
    expect(merged.drawings.BTCUSDT).toEqual(remote.drawings.BTCUSDT);
    expect(merged.settings.value.watchlist).toEqual(['SOLUSDT']);
  });

  it('sin una sincronización previa las listas se unen, sin perder ninguna', () => {
    const { kv } = flaky();
    saveDrawingsTracked(kv, 'BTCUSDT', [line()], 100);
    saveSettingsTracked(kv, { ...DEFAULT_SETTINGS, watchlist: ['ETHUSDT'] }, 100);
    const remote = snap({
      settings: { updatedAt: 200, value: { ...DEFAULT_SETTINGS, watchlist: ['SOLUSDT'] } },
      drawings: { BTCUSDT: { updatedAt: 200, value: [line()] } },
    });
    const merged = mergeWithRemote(kv, 900, [remote]);
    expect(merged.drawings.BTCUSDT).toEqual(remote.drawings.BTCUSDT);
    expect(merged.settings.value.watchlist).toEqual(['SOLUSDT', 'ETHUSDT']);
  });
});
