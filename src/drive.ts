import { tr } from './i18n';
import { timeoutSignal } from './abort';
import { applySnapshot, mergeWithRemote, parseSnapshot, saveFailed, saveSyncBase, type Snapshot } from './backup';
import type { KV } from './drawings';

/**
 * Cliente mínimo de Google Drive sobre appDataFolder (carpeta privada de la app,
 * invisible para el usuario en su Drive). No conoce Google Identity: recibe una
 * función que devuelve el token y un fetch inyectable, para probarlo con un Drive simulado.
 */

export const BACKUP_NAME = 'kairos-backup.json';
export const DRIVE_TIMEOUT_MS = 20_000;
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
    super(tr('El backup de Drive no tiene un formato válido; no se sobrescribe.', 'The Drive backup is not in a valid format; it will not be overwritten.'));
    this.name = 'InvalidBackupError';
  }
}

export interface RemoteBackup {
  id: string;
  data: unknown;
  /** Otras copias con el mismo nombre: dos dispositivos pueden crear una cada uno a la vez. */
  extras?: { id: string; data: unknown }[];
}

export interface DriveClient {
  read(): Promise<RemoteBackup | null>;
  /** Crea el fichero si `id` es null; si no, lo actualiza. Devuelve el id. */
  write(id: string | null, snap: Snapshot): Promise<string>;
  remove(id: string): Promise<void>;
}

export function createDriveClient(getToken: () => string, fetchFn: typeof fetch = (...a) => fetch(...a)): DriveClient {
  const call = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const res = await fetchFn(url, {
      ...init,
      // Sin plazo, una petición colgada deja el botón en «Sincronizando…». También corta la lectura del cuerpo.
      signal: timeoutSignal(DRIVE_TIMEOUT_MS),
      headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new DriveError(tr(`Drive respondió ${res.status}`, `Drive responded ${res.status}`), res.status);
    return res;
  };

  const download = async (id: string): Promise<{ id: string; data: unknown }> => {
    const file = await call(`${API}/files/${encodeURIComponent(id)}?alt=media`);
    let data: unknown = null;
    try {
      data = await file.json();
    } catch (e) {
      // Un corte o un plazo agotado no dicen nada de la copia: solo el JSON roto la invalida.
      if (!(e instanceof SyntaxError)) throw e;
      data = null; // parseSnapshot lo rechazará
    }
    return { id, data };
  };

  return {
    async read() {
      const q = encodeURIComponent(`name='${BACKUP_NAME}' and trashed=false`);
      // Orden fijo para que todos los dispositivos conserven la misma copia (la más antigua).
      const list = await call(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id)&orderBy=createdTime&pageSize=100`);
      const body = (await list.json()) as { files?: { id?: unknown }[] };
      const ids = (body.files ?? []).map((f) => f.id).filter((id): id is string => typeof id === 'string');
      if (ids.length === 0) return null;
      const [first, ...extras] = await Promise.all(ids.map(download));
      return extras.length ? { ...first, extras } : first;
    },

    async remove(id) {
      await call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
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
      if (typeof created.id !== 'string') throw new DriveError(tr('Drive no devolvió el id del fichero creado', 'Drive did not return the id of the new file'), res.status);
      return created.id;
    },
  };
}

/**
 * Descarga, fusiona con lo local, aplica el resultado y lo sube. Lo local se lee después de
 * descargar y se aplica sin await intermedio. Siempre se aplica y se
 * sube el resultado de mergeWithRemote (applySnapshot reescribe las marcas solo con lo que
 * contiene el snapshot). Limitación conocida: entre leer y escribir no hay bloqueo, así
 * que dos dispositivos sincronizando a la vez pueden pisarse; la siguiente sincronización
 * lo corrige solo si el otro dispositivo conservó sus datos locales.
 */
export async function syncWithDrive(
  store: KV,
  client: DriveClient,
  now: number,
): Promise<Snapshot> {
  // Primero se lee lo remoto; construir, fusionar y aplicar va después y sin ningún await
  // en medio, para no pisar ediciones hechas durante la descarga.
  const remote = await client.read();
  let target: string | null = null;
  const duplicates: string[] = [];
  const copies: Snapshot[] = [];
  if (remote) {
    for (const copy of [remote, ...(remote.extras ?? [])]) {
      const parsed = parseSnapshot(copy.data);
      if (!parsed) continue; // ilegible o de otra versión: ni se sobrescribe ni se borra
      copies.push(parsed);
      if (target === null) target = copy.id;
      else duplicates.push(copy.id);
    }
    if (target === null) throw new InvalidBackupError();
  }
  // Los símbolos remotos entran en la foto local: así un dibujo sin marca no se pierde.
  const merged = mergeWithRemote(store, now, copies, target);
  // Antes de subir: si la subida falla o se edita mientras tanto, la interfaz ya parte de la fusión.
  applySnapshot(store, merged);
  const written = await client.write(target, merged);
  // Con algo sin guardar en local, la próxima vez parecería una baja hecha aquí.
  if (!saveFailed()) saveSyncBase(store, written, merged.settings);
  // Solo tras subir la fusión. Si un borrado falla, la siguiente sincronización lo reintenta.
  await Promise.all(duplicates.map((id) => client.remove(id).catch(() => undefined)));
  return merged;
}
