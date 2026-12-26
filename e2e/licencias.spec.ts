import { expect, test } from './fixtures';

test('las licencias se leen dentro de Ajustes sin salir de la app', async ({ page, mock: _mock }) => {
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  const settings = page.getByRole('region', { name: 'Ajustes' });
  await settings.getByText('Privacidad y condiciones').click();
  const url = page.url();
  await settings.getByText('Licencias de las bibliotecas de terceros').click();
  await expect(settings.locator('pre')).toContainText('== react ');
  expect(page.url()).toBe(url);
});
