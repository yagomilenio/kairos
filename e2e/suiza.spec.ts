import { expect, test } from '@playwright/test';

const bars = Array.from({ length: 60 }, (_, i) => {
  const price = 80 + i / 10;
  return { date: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10), open: price, high: price + 1, low: price - 1, close: price, adjusted_close: price, volume: 1000 };
});

test('Suiza pinta la gráfica con la clave de EODHD y una sola consulta', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kairos:eodhd:key', 'clave-de-prueba');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'CH:NESN', interval: '1d' }));
  });
  const urls: string[] = [];
  await page.route('**/relay/eodhd/**', (route) => {
    urls.push(route.request().url());
    return route.fulfill({ json: bars });
  });
  await page.goto('/#/graficas');

  await expect(page.locator('.chart canvas').first()).toBeVisible();
  await expect.poll(() => urls.length).toBe(1);
  expect(urls[0]).toContain('/relay/eodhd/eod/NESN.SW?');
});
