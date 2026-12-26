import { describe, expect, it, vi } from 'vitest';
import { onSnapshotApplied, touchDrawings, touchSettings, type Snapshot } from './backup';
import { BACKUP_NAME, createDriveClient, DRIVE_TIMEOUT_MS, DriveError, InvalidBackupError, syncWithDrive } from './drive';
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

interface FakeFile {
  name: string;
  parents: string[];
  content: string;
}

/** Drive simulado en memoria: solo las rutas que usa el cliente. */
const fakeDrive = (token = 'tok') => {
  const files = new Map<string, FakeFile>();
  const calls: string[] = [];
  let seq = 0;

  const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    calls.push(`${method} ${url.pathname}`);
    const auth = (init.headers as Record<string, string> | undefined)?.Authorization;
    if (auth !== `Bearer ${token}`) return new Response('unauthorized', { status: 401 });

    if (method === 'GET' && url.pathname === '/drive/v3/files') {
      const q = url.searchParams.get('q') ?? '';
      const inAppData = url.searchParams.get('spaces') === 'appDataFolder';
      const found = [...files.entries()]
        .filter(([, f]) => q.includes(`name='${f.name}'`) && (!inAppData || f.parents.includes('appDataFolder')))
        .map(([id]) => ({ id }));
      return Response.json({ files: found.slice(0, Number(url.searchParams.get('pageSize') ?? 100)) });
    }
    if (method === 'GET' && url.pathname.startsWith('/drive/v3/files/')) {
      const f = files.get(decodeURIComponent(url.pathname.split('/').pop()!));
      if (!f || url.searchParams.get('alt') !== 'media') return new Response('nf', { status: 404 });
      return new Response(f.content);
    }
    if (method === 'POST' && url.pathname === '/upload/drive/v3/files') {
      const ct = (init.headers as Record<string, string>)['Content-Type'];
      const boundary = /boundary=(.+)$/.exec(ct)![1];
      const parts = String(init.body).split(`--${boundary}`);
      const meta = JSON.parse(parts[1].split('\r\n\r\n')[1].trim()) as { name: string; parents: string[] };
      const content = parts[2].split('\r\n\r\n')[1].replace(/\r\n$/, '');
      const id = `f${++seq}`;
      files.set(id, { name: meta.name, parents: meta.parents, content });
      return Response.json({ id });
    }
    if (method === 'PATCH' && url.pathname.startsWith('/upload/drive/v3/files/')) {
      const f = files.get(decodeURIComponent(url.pathname.split('/').pop()!));
      if (!f) return new Response('nf', { status: 404 });
      f.content = String(init.body);
      return Response.json({ id: url.pathname.split('/').pop() });
    }
    if (method === 'DELETE' && url.pathname.startsWith('/drive/v3/files/')) {
      files.delete(decodeURIComponent(url.pathname.split('/').pop()!));
      return new Response(null, { status: 204 });
    }
    return new Response('ruta no simulada', { status: 500 });
  }) as typeof fetch;

  const seed = (content: string) => files.set('seed', { name: BACKUP_NAME, parents: ['appDataFolder'], content });
  const remote = (): Snapshot => JSON.parse([...files.values()][0].content) as Snapshot;
  return { files, calls, fetchFn, seed, remote };
};

const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  version: 1,
  settings: { updatedAt: 0, value: DEFAULT_SETTINGS },
  drawings: {},
  ...over,
});

const line = () => newDrawing('hline', [{ t: 1, p: 1 }]);

describe('drive: cliente', () => {
  it('read devuelve null si no hay backup', async () => {
    const d = fakeDrive();
    expect(await createDriveClient(() => 'tok', d.fetchFn).read()).toBeNull();
  });

  it('write crea el fichero en appDataFolder y read lo recupera', async () => {
    const d = fakeDrive();
    const c = createDriveClient(() => 'tok', d.fetchFn);
    const s = snap({ drawings: { BTCUSDT: { updatedAt: 5, value: [line()] } } });
    const id = await c.write(null, s);
    expect([...d.files.values()][0].parents).toEqual(['appDataFolder']);
    expect(await c.read()).toEqual({ id, data: s });
  });

  it('write con id actualiza el mismo fichero y no crea otro', async () => {
    const d = fakeDrive();
    const c = createDriveClient(() => 'tok', d.fetchFn);
    const id = await c.write(null, snap());
    const s2 = snap({ settings: { updatedAt: 9, value: { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' } } });
    expect(await c.write(id, s2)).toBe(id);
    expect(d.files.size).toBe(1);
    expect(d.remote()).toEqual(s2);
  });

  it('un 401 llega como DriveError con su status', async () => {
    const d = fakeDrive('bueno');
    const err = await createDriveClient(() => 'malo', d.fetchFn).read().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect((err as DriveError).status).toBe(401);
  });

  it('si no hay token vigente falla sin hacer ninguna petición', async () => {
    const d = fakeDrive();
    const c = createDriveClient(() => {
      throw new Error('Sesión de Google caducada');
    }, d.fetchFn);
    await expect(c.read()).rejects.toThrow('caducada');
    expect(d.calls).toEqual([]);
  });

  it('una petición que no responde vence en vez de quedarse colgada', async () => {
    vi.useFakeTimers();
    try {
      const hung = ((_u: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_ok, fail) => {
          init?.signal?.addEventListener('abort', () => fail(init.signal!.reason));
        })) as typeof fetch;
      let err: unknown;
      void createDriveClient(() => 'tok', hung)
        .read()
        .catch((e: unknown) => (err = e));
      await vi.advanceTimersByTimeAsync(DRIVE_TIMEOUT_MS);
      expect((err as DOMException | undefined)?.name).toBe('TimeoutError');
    } finally {
      vi.useRealTimers();
    }
  });

  it('un JSON roto en Drive se devuelve como data null (no revienta)', async () => {
    const d = fakeDrive();
    d.seed('esto no es json{');
    expect(await createDriveClient(() => 'tok', d.fetchFn).read()).toEqual({ id: 'seed', data: null });
  });
});

describe('drive: sincronización', () => {
  it('primera sincronización sin backup: sube lo local', async () => {
    const d = fakeDrive();
    const s = mem();
    saveSettings(s, { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' });
    touchSettings(s, 100);
    const dr = line();
    saveDrawings(s, 'ETHUSDT', [dr]);
    touchDrawings(s, 'ETHUSDT', 200);
    await syncWithDrive(s, createDriveClient(() => 'tok', d.fetchFn), 1000);
    expect(d.files.size).toBe(1);
    expect(d.remote().settings.value.symbol).toBe('ETHUSDT');
    expect(d.remote().drawings.ETHUSDT).toEqual({ updatedAt: 200, value: [dr] });
  });

  it('un dispositivo nuevo con ajustes por defecto recibe lo de Drive y no lo pisa', async () => {
    const d = fakeDrive();
    const dr = line();
    d.seed(
      JSON.stringify(
        snap({
          settings: { updatedAt: 400, value: { ...DEFAULT_SETTINGS, symbol: 'SOLUSDT' } },
          drawings: { ETHUSDT: { updatedAt: 500, value: [dr] } },
        }),
      ),
    );
    const s = mem();
    await syncWithDrive(s, createDriveClient(() => 'tok', d.fetchFn), 9999);
    expect(loadSettings(s).symbol).toBe('SOLUSDT');
    expect(loadDrawings(s, 'ETHUSDT')).toEqual([dr]);
    expect(d.remote().settings.value.symbol).toBe('SOLUSDT');
    expect(d.remote().drawings.ETHUSDT.value).toEqual([dr]);
  });

  it('lo local más reciente se sube y lo remoto más reciente se baja, por símbolo', async () => {
    const d = fakeDrive();
    const remoteBtc = line();
    const remoteEth = line();
    d.seed(
      JSON.stringify(
        snap({
          drawings: {
            BTCUSDT: { updatedAt: 100, value: [remoteBtc] },
            ETHUSDT: { updatedAt: 900, value: [remoteEth] },
          },
        }),
      ),
    );
    const s = mem();
    const localBtc = line();
    saveDrawings(s, 'BTCUSDT', [localBtc]);
    touchDrawings(s, 'BTCUSDT', 500);
    saveDrawings(s, 'ETHUSDT', [line()]);
    touchDrawings(s, 'ETHUSDT', 300);
    await syncWithDrive(s, createDriveClient(() => 'tok', d.fetchFn), 1000);
    expect(loadDrawings(s, 'BTCUSDT')).toEqual([localBtc]);
    expect(loadDrawings(s, 'ETHUSDT')).toEqual([remoteEth]);
    expect(d.remote().drawings.BTCUSDT.value).toEqual([localBtc]);
    expect(d.remote().drawings.ETHUSDT.value).toEqual([remoteEth]);
  });

  it('una edición hecha mientras se descarga no se pierde', async () => {
    const d = fakeDrive();
    d.seed(JSON.stringify(snap({ drawings: { BTCUSDT: { updatedAt: 100, value: [line()] } } })));
    const s = mem();
    const mine = line();
    const racing = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).searchParams.get('alt') === 'media') {
        saveDrawings(s, 'BTCUSDT', [mine]);
        touchDrawings(s, 'BTCUSDT', 5000);
      }
      return d.fetchFn(input, init);
    }) as typeof fetch;
    await syncWithDrive(s, createDriveClient(() => 'tok', racing), 9000);
    expect(loadDrawings(s, 'BTCUSDT')).toEqual([mine]);
    expect(d.remote().drawings.BTCUSDT.value).toEqual([mine]);
  });

  it('avisa al aplicar la fusión aunque después falle la subida', async () => {
    const d = fakeDrive();
    const theirs = line();
    d.seed(JSON.stringify(snap({ drawings: { BTCUSDT: { updatedAt: 100, value: [theirs] } } })));
    const s = mem();
    const failing = (async (input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PATCH' ? new Response('caído', { status: 503 }) : d.fetchFn(input, init)) as typeof fetch;
    let seen: unknown;
    const off = onSnapshotApplied(() => {
      seen = loadDrawings(s, 'BTCUSDT');
    });
    const run = syncWithDrive(s, createDriveClient(() => 'tok', failing), 9000);
    await expect(run).rejects.toBeInstanceOf(DriveError);
    off();
    expect(seen).toEqual([theirs]);
  });

  it('sincronizar dos veces reutiliza el mismo fichero', async () => {
    const d = fakeDrive();
    const s = mem();
    saveSettings(s, { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' });
    touchSettings(s, 100);
    const c = createDriveClient(() => 'tok', d.fetchFn);
    await syncWithDrive(s, c, 1000);
    await syncWithDrive(s, c, 2000);
    expect(d.files.size).toBe(1);
  });

  it.each([
    ['texto que no es JSON', 'esto no es json{'],
    ['snapshot de otra versión', JSON.stringify({ version: 2, settings: { updatedAt: 1, value: {} } })],
  ])('backup remoto inválido (%s): lanza y no toca ni Drive ni lo local', async (_n, content) => {
    const d = fakeDrive();
    d.seed(content);
    const s = mem();
    saveSettings(s, { ...DEFAULT_SETTINGS, symbol: 'ETHUSDT' });
    touchSettings(s, 100);
    const dr = line();
    saveDrawings(s, 'ETHUSDT', [dr]);
    touchDrawings(s, 'ETHUSDT', 200);
    await expect(syncWithDrive(s, createDriveClient(() => 'tok', d.fetchFn), 1000)).rejects.toBeInstanceOf(
      InvalidBackupError,
    );
    expect(d.files.get('seed')!.content).toBe(content);
    expect(d.calls.some((c) => c.startsWith('PATCH') || c.startsWith('POST'))).toBe(false);
    expect(loadSettings(s).symbol).toBe('ETHUSDT');
    expect(loadDrawings(s, 'ETHUSDT')).toEqual([dr]);
  });
});

describe('drive: copias duplicadas', () => {
  const copy = (symbol: string, at: number) => snap({ drawings: { [symbol]: { updatedAt: at, value: [line()] } } });
  const file = (content: string): FakeFile => ({ name: BACKUP_NAME, parents: ['appDataFolder'], content });

  it('fusiona todas en la primera y borra las demás', async () => {
    const d = fakeDrive();
    d.files.set('a', file(JSON.stringify(copy('BTCUSDT', 100))));
    d.files.set('b', file(JSON.stringify(copy('ETHUSDT', 200))));
    const s = mem();
    await syncWithDrive(s, createDriveClient(() => 'tok', d.fetchFn), 1000);
    expect([...d.files.keys()]).toEqual(['a']);
    expect(Object.keys(d.remote().drawings).sort()).toEqual(['BTCUSDT', 'ETHUSDT']);
    expect(loadDrawings(s, 'ETHUSDT')).toHaveLength(1);
  });

  it('no borra una copia que no sabe leer, y sincroniza con las válidas', async () => {
    const d = fakeDrive();
    d.files.set('rota', file('no es json{'));
    d.files.set('b', file(JSON.stringify(copy('ETHUSDT', 200))));
    const s = mem();
    await syncWithDrive(s, createDriveClient(() => 'tok', d.fetchFn), 1000);
    expect(d.files.get('rota')!.content).toBe('no es json{');
    expect(loadDrawings(s, 'ETHUSDT')).toHaveLength(1);
  });

  it('si la subida falla no borra ninguna copia', async () => {
    const d = fakeDrive();
    d.files.set('a', file(JSON.stringify(copy('BTCUSDT', 100))));
    d.files.set('b', file(JSON.stringify(copy('ETHUSDT', 200))));
    const failing = (async (input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PATCH' ? new Response('caído', { status: 503 }) : d.fetchFn(input, init)) as typeof fetch;
    await expect(syncWithDrive(mem(), createDriveClient(() => 'tok', failing), 1000)).rejects.toBeInstanceOf(DriveError);
    expect([...d.files.keys()]).toEqual(['a', 'b']);
  });
});

describe('syncWithDrive: dibujos sin marca', () => {
  it('un borrado remoto antiguo no elimina un dibujo local sin marca fuera de la watchlist', async () => {
    const s = mem();
    saveDrawings(s, 'XYZUSDT', [newDrawing('hline', [{ t: 1, p: 1 }])]);
    const data: Snapshot = {
      version: 1,
      settings: { updatedAt: 0, value: DEFAULT_SETTINGS },
      drawings: { XYZUSDT: { updatedAt: 100, value: [] } },
    };
    const client = {
      read: async () => ({ id: 'f', data }),
      write: async () => 'f',
      remove: async () => undefined,
    };
    await syncWithDrive(s, client, 9000);
    expect(loadDrawings(s, 'XYZUSDT')).toHaveLength(1);
  });
});

describe('syncWithDrive: listas sin marca frente a una remota', () => {
  it('une por id en vez de sustituir la lista remota', async () => {
    const s = mem();
    const mine = line();
    const theirs = line();
    saveDrawings(s, 'BTCUSDT', [mine]);
    const d = fakeDrive();
    d.seed(JSON.stringify(snap({ drawings: { BTCUSDT: { updatedAt: 100, value: [theirs] } } })));
    await syncWithDrive(s, createDriveClient(() => 'tok', d.fetchFn), 9000);
    const ids = [theirs.id, mine.id];
    expect(loadDrawings(s, 'BTCUSDT').map((x) => x.id)).toEqual(ids);
    expect(d.remote().drawings.BTCUSDT.value.map((x) => x.id)).toEqual(ids);
    expect(d.remote().drawings.BTCUSDT.updatedAt).toBe(9000);
  });
});

describe('corte al descargar la copia', () => {
  it('no lo confunde con una copia inválida', async () => {
    const cut = new DOMException('La descarga ha tardado demasiado', 'TimeoutError');
    const fetchFn = (async (input: RequestInfo | URL) =>
      String(input).includes('alt=media')
        ? ({ ok: true, status: 200, json: () => Promise.reject(cut) } as unknown as Response)
        : Response.json({ files: [{ id: 'f1' }] })) as typeof fetch;
    await expect(syncWithDrive(mem(), createDriveClient(() => 'tok', fetchFn), 1)).rejects.toBe(cut);
  });
});
