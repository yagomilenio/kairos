import { expect, test } from './fixtures';

for (const name of ['Ajustes', 'Screener']) {
  test(`${name}: el foco entra en el panel y vuelve a su botón al cerrar`, async ({ page, mock }) => {
    await page.goto('/#/graficas');
    await expect.poll(() => mock.requests.length).toBeGreaterThan(0);

    const opener = page.getByRole('button', { name, exact: true });
    await opener.click();
    const panel = page.getByRole(name === 'Screener' ? 'main' : 'region', { name, exact: true });
    await expect(panel).toBeFocused();

    await panel.getByRole('button', { name: /Cerrar|Gráficas/ }).first().click();
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
  });
}
