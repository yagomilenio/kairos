import { expect, test } from '@playwright/test';
import { mockBinance } from './fixtures';

test.use({ viewport: { width: 360, height: 740 } });

test('los favoritos de la app nativa llevan el mini gráfico de 24 h sin desbordar', async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { androidBridge: { postMessage() {} } }));
  const mock = await mockBinance(page);
  await page.route('**/api/v3/ticker/24hr*', (route) => {
    const rows = [['BTCUSDT', '58156.12', '-1.24'], ['ETHUSDT', '2456.78', '2.31'], ['SOLUSDT', '142.05', '0.00'], ['BNBUSDT', '587.4', '-0.45']];
    return route.fulfill({ json: rows.map(([symbol, lastPrice, priceChangePercent]) => ({ symbol, lastPrice, priceChangePercent })) });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: 'Ahora no' }).click();
  const splash = page.locator('.splash');
  if (await splash.isVisible()) await splash.click();
  await expect(splash).toHaveCount(0);
  await expect(page.locator('.favorites svg.spark polyline').first()).toHaveAttribute('points', /\d+(\.\d+)?,\d+/);
  expect(mock.requests.some((u) => u.searchParams.get('interval') === '1h' && u.searchParams.get('limit') === '24')).toBe(true);
  expect(await page.locator('.favorites').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  const lefts = await page.locator('.favorites svg.spark').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  expect(new Set(lefts).size).toBe(1);
});
