import { expect, test } from './fixtures';

test('la moneda de cambio cambia el par y avisa si no existe', async ({ page }) => {
  await page.route('**/api/v3/ticker/24hr*', (route) =>
    route.fulfill({
      json: ['BTCUSDT', 'BTCEUR'].map((symbol) => ({ symbol, openPrice: '100', lastPrice: '101', quoteVolume: '1000' })),
    }),
  );
  await page.goto('/#/graficas');
  const quote = page.getByLabel('Moneda de cambio');
  await quote.selectOption('EUR');
  await expect(page.getByLabel('Símbolo')).toHaveValue('BTCEUR');
  await quote.selectOption('JPY');
  await expect(page.getByRole('alert')).toHaveText('Binance no tiene el par BTC/JPY');
  await expect(page.getByLabel('Símbolo')).toHaveValue('BTCEUR');
});
