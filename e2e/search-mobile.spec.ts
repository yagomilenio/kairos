import { expect, test } from './fixtures';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('en el móvil cada acción muestra su empresa y su bolsa', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
  await page.getByRole('combobox', { name: 'Símbolo' }).fill('AAPL');
  const option = page.getByRole('option', { name: /AAPL/ }).first();
  await expect(option.getByText('Apple')).toBeVisible();
  await expect(option.getByText('Acción · NASDAQ')).toBeVisible();
});
