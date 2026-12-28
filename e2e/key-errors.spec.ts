import { apiReply, expect, test } from './fixtures';

test('en el inicio, un precio que falla muestra — y no impide cargar los siguientes', async ({ page }) => {
  // Simula la app de Android: la pantalla de inicio con favoritos solo existe en nativo.
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:api:token', 'buena');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['US:NVDA', 'US:AAPL'] }));
  });
  await page.route('**/v1/quote*', (route) =>
    new URL(route.request().url()).searchParams.get('symbol') === 'US:NVDA'
      ? apiReply(route, { code: 'not_found', message: 'Símbolo no encontrado' }, 404)
      : apiReply(route, { price: 105, changePercent: 1, time: Date.UTC(2025, 11, 3) }),
  );
  await page.goto('/#/graficas');

  await expect(page.getByRole('button', { name: /^NVDA/ })).toContainText('—');
  await expect(page.getByRole('button', { name: /^AAPL/ })).toContainText('105');
  await expect(page.getByText('Símbolo no encontrado')).toBeVisible();
});

test('con un token guardado y rechazado se ofrece cambiarlo', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kairos:api:token', 'mala');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'US:AAPL', interval: '1d' }));
  });
  await page.goto('/#/graficas');

  await expect(page.getByText('Falta el token de la API o no es válido')).toBeVisible();
  await expect(page.getByLabel('Token de la API')).toBeVisible();
});

test('«Exportar» se ve con el mismo color que «Indicadores»', async ({ page }) => {
  await page.goto('/#/graficas');
  const color = (name: string) => page.locator('summary', { hasText: name }).evaluate((el) => getComputedStyle(el).color);

  expect(await color('Exportar')).toBe(await color('Indicadores'));
});

test('en el inicio sin red, las criptomonedas muestran — y el aviso está en español', async ({ page }) => {
  await page.route('**/relay/binance/**', (route) => route.abort());
  await page.addInitScript(() => {
    (window as unknown as { androidBridge: object }).androidBridge = { postMessage: () => {} };
    localStorage.setItem('kairos.welcomed', '1');
  });
  await page.goto('/#/graficas');

  await expect(page.getByRole('button', { name: /^BTCUSDT/ })).toContainText('—');
  await expect(page.getByText('Sin conexión. Revisa tu red.')).toBeVisible();
});

test('en el inicio, un par que Binance rechaza muestra — y los demás cargan', async ({ page }) => {
  await page.route('**/api/v3/ticker/24hr*', (route) => {
    const list = JSON.parse(new URL(route.request().url()).searchParams.get('symbols') ?? '[]') as string[];
    const headers = { 'access-control-allow-origin': '*' };
    return list.includes('MALOUSDT')
      ? route.fulfill({ status: 400, headers, json: { code: -1121, msg: 'Invalid symbol.' } })
      : route.fulfill({ headers, json: list.map((symbol) => ({ symbol, lastPrice: '101', priceChangePercent: '1' })) });
  });
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['MALOUSDT', 'BTCUSDT'] }));
  });
  await page.goto('/#/graficas');

  await expect(page.getByRole('button', { name: /^BTCUSDT/ })).toContainText('101');
  await expect(page.getByRole('button', { name: /^MALOUSDT/ })).toContainText('—');
});
