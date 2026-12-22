import { expect, test } from './fixtures';

test('añade una gráfica con otra temporalidad, persiste y se cierra', async ({ page, mock }) => {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  await page.getByRole('button', { name: '+ Gráfica' }).click();
  await expect(page.locator('.pane')).toHaveCount(2);
  await expect.poll(() => mock.requests.some((u) => u.searchParams.get('interval') === '1d')).toBe(true);

  await page.getByLabel('Temporalidad del panel').selectOption('5m');
  await expect.poll(() => mock.requests.some((u) => u.searchParams.get('interval') === '5m')).toBe(true);

  await page.reload();
  await expect(page.getByLabel('Temporalidad del panel')).toHaveValue('5m');

  await page.getByRole('button', { name: 'Cerrar panel' }).click();
  await expect(page.locator('.pane')).toHaveCount(1);
});
