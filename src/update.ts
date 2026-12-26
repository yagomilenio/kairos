/** Comprobación de actualizaciones de la app Android contra las releases de GitHub. */
import { timeoutSignal } from './abort';
import { Capacitor, registerPlugin } from '@capacitor/core';

export const LATEST_RELEASE_URL = 'https://api.github.com/repos/yagomilenio/kairos/releases/latest';

export interface Update {
  version: string;
  apkUrl: string;
}

interface UpdaterBridge {
  version(): Promise<{ versionName: string; versionCode: number }>;
  install(data: { url: string }): Promise<void>;
  cancel(): Promise<void>;
}

const bridge = registerPlugin<UpdaterBridge>('Updater');

/** "v1.2.3" -> [1, 2, 3]; cualquier otra cosa, null. */
export function parseVersion(tag: string): number[] | null {
  const m = /^v?(\d+(?:\.\d+)*)$/.exec(tag.trim());
  return m ? m[1].split('.').map(Number) : null;
}

/** ¿La release es más nueva que la versión instalada? Ante la duda, no: no se avisa. */
export function isNewer(installed: string, release: string): boolean {
  const a = parseVersion(installed);
  const b = parseVersion(release);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (b[i] ?? 0) - (a[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

/** De la respuesta de la API de GitHub, la actualización si hay APK; si no, null. */
export function updateFromRelease(json: unknown, installed: string): Update | null {
  const release = json as { tag_name?: unknown; assets?: unknown };
  if (typeof release?.tag_name !== 'string' || !Array.isArray(release.assets)) return null;
  if (!isNewer(installed, release.tag_name)) return null;
  const apk = release.assets.find(
    (a): a is { name: string; browser_download_url: string } =>
      typeof a?.name === 'string' && a.name.endsWith('.apk') && typeof a?.browser_download_url === 'string',
  );
  return apk ? { version: release.tag_name.replace(/^v/, ''), apkUrl: apk.browser_download_url } : null;
}

/** Solo en la app Android: la web se actualiza sola al recargar. */
export async function checkUpdate(fetchFn: typeof fetch = fetch): Promise<Update | null> {
  if (Capacitor.getPlatform() !== 'android') return null;
  const { versionName } = await bridge.version();
  const res = await fetchFn(LATEST_RELEASE_URL, {
    headers: { accept: 'application/vnd.github+json' },
    signal: timeoutSignal(20_000),
  });
  if (!res.ok) return null;
  return updateFromRelease(await res.json(), versionName);
}

/** Descarga el APK y abre el instalador de Android, que pide la confirmación final. */
export function installUpdate(update: Update): Promise<void> {
  return bridge.install({ url: update.apkUrl });
}

/** Detiene la descarga en curso, si la hay, para que no se abra el instalador. */
export function cancelUpdate(): Promise<void> {
  return bridge.cancel();
}

export const RECHECK_MS = 10 * 60_000;

/**
 * Busca actualización ahora y cada vez que la app vuelve a primer plano (como mucho
 * una consulta correcta cada RECHECK_MS). Devuelve la función que deja de vigilar.
 */
export function watchUpdates(
  onUpdate: (update: Update) => void,
  doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document,
  check: () => Promise<Update | null> = checkUpdate,
  now: () => number = Date.now,
): () => void {
  let alive = true;
  let busy = false;
  let checkedAt = -Infinity;
  const run = () => {
    if (busy || now() - checkedAt < RECHECK_MS) return;
    busy = true;
    check()
      .then((u) => {
        checkedAt = now();
        if (alive && u) onUpdate(u);
      })
      .catch(() => {
        // Sin red o sin GitHub no hay aviso: se reintenta al volver a la app.
      })
      .finally(() => {
        busy = false;
      });
  };
  const onVisibility = () => {
    if (doc.visibilityState === 'visible') run();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  run();
  return () => {
    alive = false;
    doc.removeEventListener('visibilitychange', onVisibility);
  };
}
