import { expect, test } from '@playwright/test';

test('en India, sin histórico se explica y se enseña el último precio', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kairos:indianapi:key', 'clave-de-prueba');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'IN:RELIANCE', interval: '1d' }));
  });
  await page.route('**/relay/indianapi/**', (route) =>
    route.fulfill({ json: { companyProfile: { exchangeCodeNse: 'RELIANCE' }, stockDetailsReusableData: { price: '1500.50', percentChange: '1.20', date: '2026-12-30', time: '15:30:00' } } }),
  );
  await page.goto('/#/graficas');

  await expect(page.getByText('La clave gratuita de IndianAPI no da histórico')).toBeVisible();
  await expect(page.getByText('INR')).toBeVisible();
});
