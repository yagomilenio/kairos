import { afterEach, describe, expect, it, vi } from 'vitest';

const bridge = { loadKeys: vi.fn(), saveKey: vi.fn() };
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' }, registerPlugin: () => bridge }));

function stubStorage(entries: [string, string][]) {
  const data = new Map(entries);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.resetModules();
});

describe('claves en Android', () => {
  it('saca de localStorage la clave de una versión anterior', async () => {
    const data = stubStorage([['k', 'secreta']]);
    bridge.loadKeys.mockResolvedValue({});
    const { getKey, initKeys } = await import('./keys');
    await initKeys(['k']);
    expect(bridge.saveKey).toHaveBeenCalledWith({ name: 'k', value: 'secreta' });
    expect(data.has('k')).toBe(false);
    expect(getKey('k')).toBe('secreta');
  });

  it('no la borra si el móvil no consigue guardarla', async () => {
    const data = stubStorage([['k', 'secreta']]);
    bridge.loadKeys.mockResolvedValue({});
    bridge.saveKey.mockRejectedValue(new Error('disco lleno'));
    const { getKey, initKeys } = await import('./keys');
    await initKeys(['k']);
    expect(data.get('k')).toBe('secreta');
    expect(getKey('k')).toBe('secreta');
  });

  it('un fallo al mover una clave no impide cargar la otra', async () => {
    stubStorage([['a', 'vieja']]);
    bridge.loadKeys.mockResolvedValue({ b: 'guardada' });
    bridge.saveKey.mockRejectedValue(new Error('disco lleno'));
    const { getKey, initKeys } = await import('./keys');
    await initKeys(['a', 'b']);
    expect(getKey('b')).toBe('guardada');
  });

  it('lee la que ya está en el móvil', async () => {
    stubStorage([]);
    bridge.loadKeys.mockResolvedValue({ k: 'guardada' });
    const { getKey, initKeys } = await import('./keys');
    await initKeys(['k']);
    expect(getKey('k')).toBe('guardada');
  });
});
