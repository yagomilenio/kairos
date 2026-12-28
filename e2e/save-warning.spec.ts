import { expect, test } from './fixtures';

test('avisa si no se puede guardar y retira el aviso al volver a poder', async ({ page }) => {
  await page.goto('/#/graficas');
  const warning = page.getByText('No se han podido guardar los últimos cambios');
  const interval = (name: string) => page.getByRole('button', { name, exact: true }).first();
  await expect(interval('4h')).toBeVisible();
  await expect(warning).toBeHidden();

  await page.evaluate(() => {
    const w = window as unknown as { setItem: Storage['setItem'] };
    w.setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('lleno', 'QuotaExceededError');
    };
  });
  await interval('4h').click();
  await expect(warning).toBeVisible();

  await page.evaluate(() => {
    Storage.prototype.setItem = (window as unknown as { setItem: Storage['setItem'] }).setItem;
  });
  await interval('1d').click();
  await expect(warning).toBeHidden();
});

test('avisa si una alerta nueva no se puede guardar', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('lleno', 'QuotaExceededError');
    };
  });
  await page.getByLabel('Precio de la alerta').fill('90000');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.locator('.alert-list li')).toHaveCount(1);
  await expect(page.getByText('No se han podido guardar los últimos cambios')).toBeVisible();
  // una ronda de vigilancia o sincronización relee las alertas: la que no se guardó debe seguir
  await page.evaluate(() => window.dispatchEvent(new Event('kairos:alerts-fired')));
  await expect(page.locator('.alert-list li')).toHaveCount(1);
});
