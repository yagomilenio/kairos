import { expect, test } from './fixtures';

test('en el inicio, un favorito de India usa IndianAPI con la clave en la cabecera', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:indianapi:key', 'de-prueba');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['IN:TCS'] }));
  });
  const seen: { url: string; key: string | undefined }[] = [];
  await page.route('**/relay/indianapi/stock*', (route) => {
    seen.push({ url: route.request().url(), key: route.request().headers()['x-api-key'] });
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { companyProfile: { exchangeCodeNse: 'TCS' }, stockDetailsReusableData: { price: '2498.60', percentChange: '1.13', date: '30 Dec 2026', time: '10:29:53' } },
    });
  });
  await page.goto('/#/graficas');

  await expect(page.locator('.favorites')).toContainText(/2\D?498[.,]6/);
  expect(seen[0]?.key).toBe('de-prueba');
  expect(seen[0]?.url).not.toContain('de-prueba');
});

test('en móvil, la nota de retraso no tapa el nombre del favorito', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:indianapi:key', 'de-prueba');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['IN:TCS'] }));
  });
  await page.route('**/relay/indianapi/stock*', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { companyProfile: { exchangeCodeNse: 'TCS' }, stockDetailsReusableData: { price: '2498.60', percentChange: '1.13', date: '30 Dec 2026', time: '10:29:53' } },
    }),
  );
  await page.goto('/#/graficas');

  await expect(page.locator('.favorites li')).toContainText(/2\D?498[.,]6/);
  const name = page.locator('.favorites li strong');
  expect(await name.evaluate((e) => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth)).toBe(true);
});
