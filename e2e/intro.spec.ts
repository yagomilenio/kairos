import { expect, test } from '@playwright/test';

test('los estilos de la intro no ocultan las gráficas', async ({ page }) => {
  await page.goto('/#/graficas');
  const chart = page.locator('section.chart');
  await expect(chart).toHaveCSS('animation-name', 'none');
  await expect(chart).toHaveCSS('opacity', '1');
});
