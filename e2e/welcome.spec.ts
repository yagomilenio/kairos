import { expect, test } from '@playwright/test';
import { mockBinance } from './fixtures';

test.use({ storageState: { cookies: [], origins: [] } });

test('la bienvenida sale solo la primera vez y la clave se puede cambiar dentro', async ({ page }) => {
  await mockBinance(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar a las gráficas' }).click();
  await expect(page.getByRole('button', { name: 'Screener' })).toBeVisible();
  await expect(page.getByLabel('Clave de Twelve Data')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clave de acciones' }).click();
  await page.getByLabel('Clave de Twelve Data').fill('buena');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByLabel('Clave de Twelve Data')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Screener' })).toBeVisible();
});
