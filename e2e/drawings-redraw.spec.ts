import { expect, test } from './fixtures';

test('los dibujos se recolocan al cambiar los paneles de indicadores', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  await page.getByRole('button', { name: 'Medir' }).click();
  const canvas = page.locator('.pane-plot > div > canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.6);
  await page.locator('summary', { hasText: 'Indicadores' }).click();
  await page.getByLabel('RSI', { exact: true }).check();
  await page.waitForTimeout(500);
  const pixels = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const shown = await pixels();
  // pointerup en el gráfico solo redibuja: si la imagen cambia, estaba desfasada
  await page.locator('.pane-plot > div > div').first().dispatchEvent('pointerup');
  expect((await pixels()) === shown).toBe(true);
});
