import { expect, test } from './fixtures';

test.use({ storageState: { cookies: [], origins: [] } });

test('la primera vez guía por los mercados y sus claves, y no vuelve', async ({ page }) => {
  await page.goto('/#/graficas');
  const next = page.getByRole('button', { name: 'Siguiente' });
  await next.click();
  await expect(page.getByRole('button', { name: 'Entrar con Google' })).toBeVisible();
  await next.click();
  await page.getByRole('checkbox', { name: /Acciones de EE/ }).check();
  await expect(page.getByRole('button', { name: 'Saltar' })).toBeHidden();
  await next.click();
  const done = page.getByRole('button', { name: 'Terminar' });
  await expect(done).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Saltar' })).toBeHidden();
  await page.getByLabel('Clave de Twelve Data').fill('clave-1234');
  await done.click();
  await expect(page.locator('section.chart')).toBeVisible();
  const watchlist = await page.evaluate(() => JSON.parse(localStorage.getItem('kairos:settings')!).watchlist);
  expect(watchlist).toContain('US:AAPL');
  await page.reload();
  await expect(page.locator('section.chart')).toBeVisible();
});

test('se puede saltar', async ({ page }) => {
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Saltar' }).click();
  await expect(page.locator('section.chart')).toBeVisible();
});

test('quien ya tiene ajustes no ve el asistente', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kairos:settings', '{}'));
  await page.goto('/#/graficas');
  await expect(page.locator('section.chart')).toBeVisible();
});
