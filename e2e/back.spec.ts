import { expect, test } from './fixtures';

for (const name of ['Screener', 'Ajustes']) {
  test(`atrás cierra ${name} sin salir de la gráfica`, async ({ page }) => {
    await page.goto('/#/');
    await page.goto('/#/graficas');
    await expect(page.locator('.status')).toHaveText('en vivo');
    await page.getByRole('button', { name, exact: true }).click();
    const panel = page.locator('.screener, .settings');
    await expect(panel.first()).toBeVisible();
    await page.goBack();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/#\/graficas$/);
  });
}

test('cerrar un panel desde la interfaz no deja una entrada de más', async ({ page }) => {
  await page.goto('/#/');
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  const button = page.getByRole('button', { name: 'Ajustes', exact: true });
  await button.click();
  await button.click();
  await expect.poll(() => page.evaluate(() => history.state)).toBeNull();
  await page.goBack();
  await expect(page).toHaveURL(/#\/$/);
});
