import { expect, test } from './fixtures';

test('los indicadores y herramientas nuevos se activan sin errores', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  await page.locator('summary', { hasText: 'Indicadores' }).click();
  for (const name of ['ATR', 'Estocástico', 'CCI', 'Williams %R', 'Momentum', 'ADX']) {
    await page.getByLabel(name, { exact: true }).check();
  }
  await page.locator('summary', { hasText: 'Indicadores' }).click();
  await page.getByRole('button', { name: 'Medir' }).click();
  const box = await page.locator('.pane-plot > div > canvas').boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.2);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.15);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('kairos:drawings:BTCUSDT') ?? ''))
    .toContain('"measure"');
  expect(errors).toEqual([]);
});

test('en móvil la gráfica crece con cada panel de indicador', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  const height = async () => (await page.locator('section.chart').boundingBox())!.height;
  const before = await height();
  await page.locator('summary', { hasText: 'Indicadores' }).click();
  for (const name of ['RSI', 'MACD', 'ATR']) await page.getByLabel(name, { exact: true }).check();
  await expect.poll(height).toBeCloseTo(before + 3 * 70, 0);
});
