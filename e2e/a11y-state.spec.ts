import { expect, test } from './fixtures';

test('el estado activo se expone a los lectores de pantalla, no solo con la clase on', async ({ page }) => {
  await page.goto('/#/graficas');
  await page.locator('.group.intervals button').filter({ hasText: /^1h$/ }).click();
  await expect(page.locator('.group.intervals button[aria-pressed="true"]')).toHaveText('1h');

  const tools = page.locator('aside.tools');
  await tools.getByRole('button', { name: 'Rectángulo' }).click();
  await expect(tools.locator('button[aria-pressed="true"]')).toHaveText('Rectángulo');

  const settings = page.getByRole('button', { name: 'Ajustes', exact: true });
  await expect(settings).toHaveAttribute('aria-expanded', 'false');
  await settings.click();
  await expect(settings).toHaveAttribute('aria-expanded', 'true');
});

test('la gráfica y el screener tienen un main, un título y regiones con nombre', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gráfica de BTCUSDT');
  await expect(page.getByRole('complementary', { name: 'Herramientas de dibujo' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Lista de seguimiento' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Gráfico', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Screener');
});
