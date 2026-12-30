import type { Page } from '@playwright/test';
import { apiReply, expect, test } from './fixtures';

// La pantalla de inicio con favoritos solo existe en nativo.
async function openHome(page: Page, key: string) {
  await page.addInitScript((key) => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:sahmk:key', key);
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['SA:2222'] }));
  }, key);
  await page.goto('/#/graficas');
}

test('SAHMK: precio y búsqueda con la clave solo en la cabecera', async ({ page }) => {
  const sent: { url: string; key?: string }[] = [];
  await page.route('**/relay/sahmk/**', async (route) => {
    const request = route.request();
    sent.push({ url: request.url(), key: (await request.allHeaders())['x-api-key'] });
    await apiReply(
      route,
      request.url().includes('/companies/')
        ? { total: 1, results: [{ symbol: '1120', name_en: 'Al Rajhi Bank' }] }
        : { price: 25.5, change_percent: -0.4, updated_at: new Date().toISOString() },
    );
  });
  await openHome(page, 'clave-de-prueba');

  await expect(page.getByRole('button', { name: /^2222/ })).toContainText('25,5');

  await page.keyboard.press('/');
  await page.getByRole('combobox', { name: 'Símbolo' }).fill('rajhi');
  await expect(page.getByRole('option', { name: /Al Rajhi Bank/ })).toBeVisible();

  expect(sent.length).toBe(2);
  for (const { url, key } of sent) {
    expect(url).not.toContain('clave-de-prueba');
    expect(key).toBe('clave-de-prueba');
  }
});

test('SAHMK: una clave no válida se avisa', async ({ page }) => {
  await page.route('**/relay/sahmk/**', (route) => apiReply(route, {}, 401));
  await openHome(page, 'mala');

  await expect(page.getByRole('button', { name: /^2222/ })).toContainText('—');
  await expect(page.getByRole('alert')).toContainText('SAHMK rechaza la clave');
});
