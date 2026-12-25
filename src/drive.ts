import { applySnapshot, buildSnapshot, mergeSnapshots, parseSnapshot, type Snapshot } from './backup';
import type { KV } from './drawings';

/**
 * Cliente mínimo de Google Drive sobre appDataFolder (carpeta privada de la app,
 * invisible para el usuario en su Drive). No conoce Google Identity: recibe una
 * función que devuelve el token y un fetch inyectable, para probarlo con un Drive simulado.
 */

export const BACKUP_NAME = 'kairos-backup.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

/** El fichero remoto existe pero no es un snapshot válido: no se sobrescribe. */
export class InvalidBackupError extends Error {
  constructor() {
    super('El backup de Drive no tiene un formato válido; no se sobrescribe.');
    this.name = 'InvalidBackupError';
  }
}

export interface RemoteBackup {
  id: string;
  data: unknown;
}

export interface DriveClient {
  read(): Promise<RemoteBackup | null>;
  /** Crea el fichero si `id` es null; si no, lo actualiza. Devuelve el id. */
  write(id: string | null, snap: Snapshot): Promise<string>;
}

export function createDriveClient(getToken: () => string, fetchFn: typeof fetch = (...a) => fetch(...a)): DriveClient {
  const call = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const res = await fetchFn(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new DriveError(`Drive respondió ${res.status}`, res.status);
    return res;
  };

  return {
    async read() {
      const q = encodeURIComponent(`name='${BACKUP_NAME}' and trashed=false`);
      const list = await call(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id)&pageSize=1`);
      const body = (await list.json()) as { files?: { id?: unknown }[] };
      const id = body.files?.[0]?.id;
      if (typeof id !== 'string') return null;
      const file = await call(`${API}/files/${encodeURIComponent(id)}?alt=media`);
      let data: unknown = null;
      try {
        data = await file.json();
      } catch {
        data = null; // JSON roto: parseSnapshot lo rechazará
      }
      return { id, data };
    },

    async write(id, snap) {
      const content = JSON.stringify(snap);
      if (id) {
        await call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: content,
        });
        return id;
      }
      const boundary = `kairos-${Math.random().toString(36).slice(2)}`;
      const meta = JSON.stringify({ name: BACKUP_NAME, parents: ['appDataFolder'], mimeType: 'application/json' });
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
      const res = await call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
      const created = (await res.json()) as { id?: unknown };
      if (typeof created.id !== 'string') throw new DriveError('Drive no devolvió el id del fichero creado', res.status);
      return created.id;
    },
  };
}

/**
 * Descarga, fusiona con lo local, aplica el resultado y lo sube. Lo local se lee después de
 * descargar y se aplica sin await intermedio. Siempre se aplica y se
 * sube el resultado de mergeSnapshots (applySnapshot reescribe las marcas solo con lo que
 * contiene el snapshot). Limitación conocida: entre leer y escribir no hay bloqueo, así
 * que dos dispositivos sincronizando a la vez pueden pisarse; la siguiente sincronización
 * lo corrige solo si el otro dispositivo conservó sus datos locales.
 */
export async function syncWithDrive(
  store: KV,
  client: DriveClient,
  now: number,
  onApply?: () => void,
): Promise<Snapshot> {
  // Primero se lee lo remoto; construir, fusionar y aplicar va después y sin ningún await
  // en medio, para no pisar ediciones hechas durante la descarga.
  const remote = await client.read();
  const local = buildSnapshot(store, now);
  let merged = local;
  if (remote) {
    const parsed = parseSnapshot(remote.data);
    if (!parsed) throw new InvalidBackupError();
    merged = mergeSnapshots(local, parsed);
  }
  applySnapshot(store, merged);
  // Antes de subir: si la subida falla o se edita mientras tanto, la interfaz ya parte de la fusión.
  onApply?.();
  await client.write(remote?.id ?? null, merged);
  return merged;
}
