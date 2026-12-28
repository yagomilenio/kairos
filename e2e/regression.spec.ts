import { expect, test } from './fixtures';

test('en el inicio, un token que Drive rechaza se descarta y el siguiente clic vuelve a pedirlo', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { signIns: number; google: unknown };
    w.signIns = 0;
    w.google = {
      accounts: {
        oauth2: {
          initTokenClient: (c: { callback: (r: { access_token: string }) => void }) => ({
            requestAccessToken: () => {
              w.signIns += 1;
              c.callback({ access_token: 'rechazado' });
            },
          }),
          revoke: () => {},
        },
      },
    };
  });
  await page.route('https://www.googleapis.com/**', (route) =>
    route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, json: {} }),
  );
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Entrar con Google' });
  const signIns = () => page.evaluate(() => (window as unknown as { signIns: number }).signIns);

  await button.click();
  await expect(page.getByText('La sesión de Google ha caducado')).toBeVisible();
  expect(await signIns()).toBe(1);

  await button.click();
  await expect.poll(signIns).toBe(2);
});

test('una comprobación de divisa que llega tarde no deshace el cambio de símbolo', async ({ page }) => {
  let hold = false;
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/v3/ticker/24hr*', async (route) => {
    if (hold) {
      hold = false;
      await gate;
    }
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: ['BTCUSDT', 'ETHUSDT', 'BTCEUR'].map((symbol) => ({ symbol, openPrice: '100', lastPrice: '101', quoteVolume: '1000' })),
    });
  });
  await page.goto('/#/graficas');
  const search = page.getByRole('combobox', { name: 'Símbolo' });

  hold = true;
  await page.getByLabel('Moneda de cambio').selectOption('EUR');
  await expect.poll(() => hold).toBe(false);
  await search.fill('ETHUSDT');
  await expect(page.getByRole('option').first()).toContainText('ETH');
  await search.press('Enter');
  await expect(search).toHaveValue('ETHUSDT');

  const late = page.waitForResponse('**/api/v3/ticker/24hr*');
  release();
  await (await late).finished();
  // No hay nada visible que esperar cuando la respuesta se ignora: se deja tiempo a que se procese.
  await page.waitForTimeout(500);
  await expect(search).toHaveValue('ETHUSDT');
});
