import { test, expect } from './fixtures';

test('si las gráficas no se descargan, avisa y permite recargar', async ({ page, mock: _mock }) => {
  await page.route(/\/(assets\/App-[^/]*\.js|src\/App\.tsx)/, (route) => route.abort());
  await page.goto('/#/graficas');
  await expect(page.getByRole('alert')).toContainText('No se han podido cargar');
  await expect(page.getByRole('button', { name: 'Recargar' })).toBeVisible();
});

test('mientras las gráficas se descargan, muestra «Cargando…»', async ({ page, mock: _mock }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/(assets\/App-[^/]*\.js|src\/App\.tsx)/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/#/graficas', { waitUntil: 'commit' });
  const loading = page.getByRole('status').filter({ hasText: 'Cargando…' });
  await expect(loading).toBeVisible();
  release();
  await expect(loading).toBeHidden();
  await expect(page.getByRole('button', { name: 'Screener', exact: true })).toBeVisible();
});
