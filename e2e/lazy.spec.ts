import { test, expect } from './fixtures';

test('si las gráficas no se descargan, avisa y permite recargar', async ({ page, mock: _mock }) => {
  await page.route(/\/(assets\/App-[^/]*\.js|src\/App\.tsx)/, (route) => route.abort());
  await page.goto('/#/graficas');
  await expect(page.getByRole('alert')).toContainText('No se han podido cargar');
  await expect(page.getByRole('button', { name: 'Recargar' })).toBeVisible();
});
