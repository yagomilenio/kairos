import { expect, test } from './fixtures';

const headers = { 'access-control-allow-origin': '*' };
const bars = Array.from({ length: 60 }, (_, i) => ({
  time: new Date(Date.UTC(2026, 9, 1 + i)).toISOString(),
  open: 10 + i / 10,
  high: 11 + i / 10,
  low: 9 + i / 10,
  close: 10.5 + i / 10,
  volume: 1000,
}));

test('con clave de oanor, la gráfica de Emiratos y la cotización de Nueva Zelanda salen del relé', async ({ page }) => {
  const asked: URL[] = [];
  await page.route('**/relay/oanor/**', (route) => {
    const url = new URL(route.request().url());
    asked.push(url);
    const data = url.pathname.endsWith('/history')
      ? { bars }
      : url.pathname.includes('newzealand')
        ? { quotes: [{ symbol: 'AIR', last: 123, change_pct: 2, market_time: '2026-12-29T04:00:00Z' }] }
        : { quotes: [{ price: 456, change: 1, change_percent: 1, market_time: '2026-12-29T10:00:00Z' }] };
    return route.fulfill({ headers, json: { success: true, data } });
  });
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:oanor:key', 'mi-clave');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'AE:EMAAR', interval: '1d', watchlist: ['NZ:AIR', 'AE:EMAAR'] }));
  });
  await page.goto('/#/graficas');

  await expect(page.getByRole('button', { name: /^AIR/ })).toContainText('123');
  await expect(page.getByRole('button', { name: /^EMAAR/ })).toContainText('456');
  await expect.poll(() => asked.some((u) => u.pathname.endsWith('/history'))).toBe(true);
  expect(asked.every((u) => u.searchParams.get('apikey') === 'mi-clave')).toBe(true);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: /^EMAAR/ }).click();
  await expect(page.locator('section.chart canvas').first()).toBeVisible();
  await page.waitForTimeout(1500);
});

test('con una clave de oanor rechazada, Favoritos no dice que falta la clave', async ({ page }) => {
  await page.route('**/relay/oanor/**', (route) => route.fulfill({ status: 401, headers, json: { success: false } }));
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:oanor:key', 'mala');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'BTCUSDT', interval: '1d', watchlist: ['AE:EMAAR'] }));
  });
  await page.goto('/#/graficas');

  await expect(page.getByText('Clave de oanor no válida').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^EMAAR/ })).not.toContainText('Sin clave');
});
