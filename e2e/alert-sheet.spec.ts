import { expect, test } from './fixtures';

test.use({ viewport: { width: 390, height: 844 } });

test('en móvil, la hoja de alerta parte del precio actual y crea la alerta con un atajo', async ({ page, mock }) => {
  await page.goto('/#/graficas');
  await expect.poll(() => mock.requests.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: '+ Alerta' }).click();
  const sheet = page.getByRole('dialog', { name: /Nueva alerta/ });
  const create = sheet.getByRole('button', { name: 'Crear alerta' });
  await expect(sheet.getByLabel('Precio de la alerta')).not.toHaveValue('');
  await expect(create).toBeDisabled();

  const input = sheet.getByLabel('Precio de la alerta');
  await input.focus();
  await expect(input).toHaveValue('');
  await expect(input).toHaveAttribute('placeholder', /\d/);
  await expect(create).toBeDisabled();

  await sheet.getByRole('button', { name: '+5 %' }).click();
  await expect(sheet.getByText(/Avisará si sube/)).toBeVisible();
  await create.click();

  await expect(sheet).toBeHidden();
  await expect(page.locator('.alert-list li')).toHaveCount(1);
});
