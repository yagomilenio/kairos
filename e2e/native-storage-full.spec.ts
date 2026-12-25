import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { LATEST_RELEASE_URL } from '../src/update';

/** Simula la app Android con el almacenamiento lleno: leer funciona y escribir las claves dadas lanza. */
async function androidFull(page: Page, keys: string[], welcomed: boolean) {
  await page.addInitScript(
    ({ keys, welcomed }) => {
      const w = window as unknown as Record<string, unknown>;
      w.androidBridge = { postMessage: () => {} };
      w.Capacitor = {
        PluginHeaders: [{ name: 'Updater', methods: [{ name: 'version', rtype: 'promise' }] }],
        nativePromise: () => Promise.resolve({ versionName: '1.0', versionCode: 1 }),
      };
      if (welcomed) localStorage.setItem('kairos.welcomed', '1');
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (keys.includes(k)) throw new DOMException('lleno', 'QuotaExceededError');
        set.call(this, k, v);
      };
    },
    { keys, welcomed },
  );
}

test('la bienvenida se cierra aunque no se pueda guardar', async ({ page }) => {
  await androidFull(page, ['kairos.welcomed'], false);
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: 'Ahora no' }).click();
  await expect(page.getByRole('button', { name: 'Ahora no' })).toBeHidden();
  await expect(page.getByRole('heading', { name: '¿Quieres seguir acciones?' })).toBeHidden();
});

test('el aviso de actualización se cierra aunque no se pueda guardar', async ({ page }) => {
  await page.route(LATEST_RELEASE_URL, (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { tag_name: 'v9.0', assets: [{ name: 'k.apk', browser_download_url: 'https://example.invalid/k.apk' }] },
    }),
  );
  await androidFull(page, ['kairos.updateDismissed'], true);
  await page.goto('/');
  const banner = page.locator('.update-banner');
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Ahora no' }).click();
  await expect(banner).toBeHidden();
});
