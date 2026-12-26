import { test, expect } from './fixtures';

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

test('en táctil los controles miden al menos 40px y la watchlist se ve', async ({ page }) => {
  await page.goto('/#/graficas');
  await expect(page.getByRole('complementary', { name: 'Lista de seguimiento' })).toBeVisible();
  const low = await page.locator('.app button, .app select, .app .menu summary').evaluateAll((els) =>
    els.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 39.5).map((e) => e.outerHTML.slice(0, 80)),
  );
  expect(low).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('en táctil los campos, casillas y desplegables también miden 40px', async ({ page }) => {
  await page.goto('/#/graficas');
  const low = () =>
    page.locator('.app input:not([type="checkbox"]), .app label.chk, .app summary').evaluateAll((els) =>
      els.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 39.5).map((e) => e.outerHTML.slice(0, 80)),
    );
  await expect(page.getByRole('combobox', { name: 'Símbolo' })).toBeVisible();
  await page.locator('.menu summary').filter({ hasText: 'Indicadores' }).click();
  await expect(page.locator('.app label.chk').first()).toBeVisible();
  expect(await low()).toEqual([]);
  await page.locator('.menu summary').filter({ hasText: 'Indicadores' }).click();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  expect(await low()).toEqual([]);
  await page.getByRole('button', { name: 'Screener' }).click();
  await expect(page.getByText('Columnas', { exact: true })).toBeVisible();
  expect(await low()).toEqual([]);
});

test('en táctil las cabeceras del screener miden al menos 24px de ancho', async ({ page }) => {
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Screener' }).click();
  const headers = page.locator('.screener th button');
  await expect(headers.first()).toBeVisible();
  const narrow = await headers.evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width < 23.5).map((e) => e.textContent));
  expect(narrow).toEqual([]);
});

test('en móvil el menú de exportar queda dentro de la pantalla', async ({ page }) => {
  await page.goto('/#/graficas');
  await page.locator('.export-menu summary').click();
  const box = await page.locator('.export-menu .menu-body').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
});

test('los campos de clave dicen qué hay que pegar', async ({ page }) => {
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const fields = page.locator('.app input[type="password"]');
  await expect(fields.first()).toBeVisible();
  for (const field of await fields.all()) await expect(field).toHaveAttribute('placeholder', 'Pega aquí tu clave');
});

test('en móvil la moneda comparte fila con el buscador', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/#/graficas');
  const search = await page.locator('.bar .search').boundingBox();
  const quote = await page.locator('.bar select').first().boundingBox();
  expect(Math.abs(search!.y + search!.height / 2 - (quote!.y + quote!.height / 2))).toBeLessThan(10);
});

test('en táctil las opciones del menú de columnas se pueden pulsar', async ({ page }) => {
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  await page.getByText('Columnas', { exact: true }).click();
  await expect(page.locator('.col-menu label').first()).toBeVisible();
  const small = await page.locator('.col-menu label, .col-menu button').evaluateAll((els) =>
    els
      .map((e) => ({ text: e.getAttribute('aria-label') ?? e.textContent, box: e.getBoundingClientRect() }))
      .filter(({ box }) => box.height < 39.5 || box.width < 39.5)
      .map(({ text, box }) => `${text} ${Math.round(box.width)}x${Math.round(box.height)}`),
  );
  expect(small).toEqual([]);
});

test('en Ajustes los campos de clave no quedan pegados al texto', async ({ page, mock: _mock }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/#/graficas');
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  const campos = page.locator('.settings input[type="password"]');
  await expect(campos.first()).toBeVisible();
  const margenes = await campos.evaluateAll((els) => els.map((e) => { const s = getComputedStyle(e); return Math.min(parseFloat(s.marginTop), parseFloat(s.marginBottom)); }));
  expect(Math.min(...margenes)).toBeGreaterThanOrEqual(8);
});
