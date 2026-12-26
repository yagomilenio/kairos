import { expect, test } from '@playwright/test';
import { mockBinance } from './fixtures';

test('buscar con el prefijo US: encuentra la acción', async ({ page }) => {
  await mockBinance(page);
  await page.goto('/#/graficas');
  const search = page.getByRole('combobox', { name: 'Símbolo' });
  await search.click();
  await search.fill('us:aapl');
  await expect(page.getByRole('option').first()).toContainText('AAPL');
});
