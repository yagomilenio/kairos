import { expect, test } from '@playwright/test';
import { mockBinance } from './fixtures';

test('"/" presenta la app, el logo vuelve a ella y el token se cambia en ajustes', async ({ page }) => {
  await mockBinance(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Abrir las gráficas' }).click();
  await expect(page.getByRole('button', { name: 'Screener' })).toBeVisible();
  await expect(page.getByLabel('Token de la API')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await page.getByLabel('Token de la API').fill('buena');
  await page.getByRole('button', { name: 'Guardar token' }).click();
  await expect(page.getByText('Token guardado (termina en uena).')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Screener' })).toBeVisible();
  await page.getByRole('link', { name: 'Kairos' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
