/** Comprobación de actualizaciones de la app Android contra las releases de GitHub. */
import { Capacitor, registerPlugin } from '@capacitor/core';

export const LATEST_RELEASE_URL = 'https://api.github.com/repos/yagomilenio/kairos/releases/latest';

export interface Update {
  version: string;
  apkUrl: string;
}

interface UpdaterBridge {
  version(): Promise<{ versionName: string; versionCode: number }>;
  install(data: { url: string }): Promise<void>;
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
  const res = await fetchFn(LATEST_RELEASE_URL, { headers: { accept: 'application/vnd.github+json' } });
  if (!res.ok) return null;
  return updateFromRelease(await res.json(), versionName);
}

/** Descarga el APK y abre el instalador de Android, que pide la confirmación final. */
export function installUpdate(update: Update): Promise<void> {
  return bridge.install({ url: update.apkUrl });
}
