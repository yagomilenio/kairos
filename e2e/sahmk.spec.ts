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

test('SAHMK en la web: busca sin Twelve Data y enseña el precio en la gráfica', async ({ page }) => {
  await page.route('**/relay/twelvedata/**', (route) => apiReply(route, {}, 503));
  await page.route('**/relay/sahmk/**', (route) =>
    apiReply(
      route,
      route.request().url().includes('/companies/')
        ? { total: 1, results: [{ symbol: '2222', name_en: 'Saudi Arabian Oil Co.' }] }
        : { price: 26.36, change_percent: 0.46, updated_at: new Date().toISOString() },
    ),
  );
  await page.addInitScript(() => localStorage.setItem('kairos:sahmk:key', 'clave-de-prueba'));
  await page.goto('/#/graficas');

  const box = page.getByRole('combobox', { name: 'Símbolo' });
  await box.click();
  await box.fill('arabian oil');
  await page.getByRole('option', { name: /Saudi Arabian Oil/ }).click();

  await expect(page.getByRole('alert')).toContainText('Último precio: 26,36 SAR (+0,46 %)');
});

test('SAHMK en la web: una clave no válida se avisa al buscar y en la gráfica', async ({ page }) => {
  await page.route('**/relay/sahmk/**', (route) => apiReply(route, {}, 403));
  await page.addInitScript(() => {
    localStorage.setItem('kairos:sahmk:key', 'mala');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'SA:2222' }));
  });
  await page.goto('/#/graficas');

  await expect(page.getByRole('alert')).toContainText('SAHMK rechaza la clave');
  const box = page.getByRole('combobox', { name: 'Símbolo' });
  await box.click();
  await box.fill('rajhi');
  await expect(page.getByRole('listbox', { name: 'Resultados' })).toContainText('SAHMK rechaza la clave');
});

test('SAHMK: al guardar la clave, los favoritos se actualizan sin recargar', async ({ page }) => {
  await page.route('**/relay/sahmk/**', (route) => apiReply(route, { price: 25.5, change_percent: -0.4, updated_at: new Date().toISOString() }));
  await page.route('**/v1/quote*', (route) => apiReply(route, {}, 503));
  // Guardar una clave en Android espera la respuesta del puente nativo.
  await page.addInitScript(() => {
    Object.assign(window, {
      Capacitor: {
        PluginHeaders: [{ name: 'WidgetBridge', methods: [{ name: 'saveKey', rtype: 'promise' }, { name: 'loadKeys', rtype: 'promise' }] }],
        nativePromise: () => Promise.resolve({}),
      },
    });
  });
  await openHome(page, '');
  const favorite = page.getByRole('button', { name: /^2222/ });
  await expect(favorite).toContainText('—');

  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByLabel('Clave de SAHMK', { exact: true }).fill('clave-de-prueba');
  await page.getByRole('button', { name: 'Guardar clave de SAHMK' }).click();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await expect(favorite).toContainText('25,5');
});

test('SAHMK: en móvil la nota de retraso no tapa el nombre del favorito', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('**/relay/sahmk/**', (route) => apiReply(route, { price: 26.26, change_percent: 0.08, updated_at: new Date().toISOString() }));
  await openHome(page, 'clave-de-prueba');
  const favorite = page.getByRole('button', { name: /^2222/ });
  await expect(favorite).toContainText('26,26');

  const name = favorite.locator('strong');
  expect(await name.evaluate((e) => e.scrollWidth > 0 && e.clientWidth >= e.scrollWidth)).toBe(true);
});
