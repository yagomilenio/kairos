import { expect, test } from './fixtures';

const usage = (page: import('@playwright/test').Page) =>
  page.route('https://api.twelvedata.com/api_usage*', (route) => {
    const good = new URL(route.request().url()).searchParams.get('apikey') === 'clave-buena';
    return route.fulfill({
      status: good ? 200 : 401,
      headers: { 'access-control-allow-origin': '*' },
      json: good ? { current_usage: 1 } : { status: 'error', code: 401 },
    });
  });

async function openSettings(page: import('@playwright/test').Page, name = 'Ajustes') {
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  return page.getByRole('region', { name });
}

test('«Probar» distingue una clave mala de una buena sin guardarla', async ({ page }) => {
  await usage(page);
  const settings = await openSettings(page);
  const field = settings.getByLabel('Clave de Twelve Data');
  const check = settings.getByRole('button', { name: 'Probar' }).first();

  await field.fill('clave-mala');
  await check.click();
  await expect(settings.getByText('El proveedor no reconoce la clave.')).toBeVisible();
  await field.fill('clave-buena');
  await expect(settings.getByText('El proveedor no reconoce la clave.')).toHaveCount(0);
  await check.click();
  await expect(settings.getByText('La clave funciona.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('kairos:twelvedata:key'))).toBeNull();
});

test('una clave guardada se borra tras confirmar', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sembrada')) return;
    sessionStorage.setItem('sembrada', '1');
    localStorage.setItem('kairos:twelvedata:key', 'clave-buena');
  });
  const settings = await openSettings(page);
  await settings.getByRole('button', { name: 'Borrar', exact: true }).click();
  await settings.getByRole('button', { name: 'Confirmar borrado' }).click();
  await expect(settings.getByLabel('Clave de Twelve Data')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await expect(settings.getByLabel('Clave de Twelve Data')).toBeVisible();
});

test.describe('en un dispositivo en inglés', () => {
  test.use({ locale: 'en-US' });

  test('el asistente sale en inglés', async ({ page }) => {
    const settings = await openSettings(page);
    await expect(settings.getByRole('heading', { name: 'Connect your data' })).toBeVisible();
    await expect(settings.getByLabel('Twelve Data key')).toBeVisible();
    await expect(settings.getByLabel('EODHD key')).toHaveCount(0);
  });
});
