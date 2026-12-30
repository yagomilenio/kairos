import { apiReply, expect, test } from './fixtures';
import type { Page } from '@playwright/test';

async function openHome(page: Page, key?: string) {
  await page.addInitScript((key) => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    if (key) localStorage.setItem('kairos:mansa:key', key);
  }, key);
  await page.goto('/#/graficas');
}

test('con clave de MansaAPI se busca al enviar y se muestra la atribución', async ({ page }) => {
  const auth: (string | undefined)[] = [];
  await page.route('**/relay/mansa/**', (route) => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' } });
    }
    auth.push(route.request().headers()['authorization']);
    return apiReply(route, {
      success: true,
      data: [{ ticker: 'MTNGH', name: 'MTN Ghana', exchange: 'GSE', currency: 'GHS', price: 6.65, change_pct: -1.3353, last_updated: '2026-12-30T07:30:32Z' }],
    });
  });
  await openHome(page, 'clave-de-prueba');

  const panel = page.getByRole('region', { name: 'Bolsas africanas' });
  await panel.getByRole('textbox').fill('mtn');
  expect(auth).toHaveLength(0);
  await panel.getByRole('textbox').press('Enter');

  await expect(panel.getByRole('listitem')).toContainText('MTNGH');
  await expect(panel.getByRole('listitem')).toContainText('GHS');
  await expect(panel.getByRole('link', { name: 'Data by MansaAPI' })).toBeVisible();
  expect(auth).toEqual(['Bearer clave-de-prueba']);
});

test('en la web, el panel está en la pestaña de acciones del Screener', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kairos:mansa:key', 'clave-de-prueba'));
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Screener' }).click();
  await page.getByRole('tab', { name: 'Acciones' }).click();

  await expect(page.getByRole('region', { name: 'Bolsas africanas' })).toBeVisible();
});

test('sin clave de MansaAPI no aparece el panel', async ({ page }) => {
  await openHome(page);

  await expect(page.getByRole('heading', { name: 'Favoritos' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Bolsas africanas' })).toHaveCount(0);
});
