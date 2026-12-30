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
