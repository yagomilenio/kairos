import { expect, test } from './fixtures';

test('en el inicio, un precio que falla muestra — y no impide cargar los siguientes', async ({ page }) => {
  // Simula la app de Android: la pantalla de inicio con favoritos solo existe en nativo.
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:twelvedata:key', 'buena');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['US:NVDA', 'US:AAPL'] }));
  });
  await page.route('https://api.twelvedata.com/quote*', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: new URL(route.request().url()).searchParams.get('symbol') === 'NVDA' ? { status: 'error', code: 401 } : { close: '105', percent_change: '1' },
    }),
  );
  await page.goto('/#/graficas');

  await expect(page.getByRole('button', { name: /^NVDA/ })).toContainText('—');
  await expect(page.getByRole('button', { name: /^AAPL/ })).toContainText('105');
  await expect(page.getByText('Clave de Twelve Data no válida')).toBeVisible();
});

test('con una clave guardada y rechazada se ofrece cambiarla', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kairos:twelvedata:key', 'mala');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'US:AAPL', interval: '1d' }));
  });
  await page.goto('/#/graficas');

  await expect(page.getByText('Cambiar la clave de acciones.')).toBeVisible();
  await expect(page.getByText('Las acciones de EE. UU. no están configuradas.')).toHaveCount(0);
});

test('«Exportar» se ve con el mismo color que «Indicadores»', async ({ page }) => {
  await page.goto('/#/graficas');
  const color = (name: string) => page.locator('summary', { hasText: name }).evaluate((el) => getComputedStyle(el).color);

  expect(await color('Exportar')).toBe(await color('Indicadores'));
});

test('en el inicio sin red, las criptomonedas muestran — y el aviso está en español', async ({ page }) => {
  await page.route('**/data-api.binance.vision/**', (route) => route.abort());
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

test('en el inicio, el aviso nombra todos los valores que han fallado', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:twelvedata:key', 'mala');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['US:NVDA', 'US:AAPL'] }));
  });
  await page.route('https://api.twelvedata.com/quote*', (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { status: 'error', code: 401 } }),
  );
  await page.goto('/#/graficas');

  await expect(page.getByRole('alert')).toContainText('NVDA, AAPL: Clave de Twelve Data no válida');
});

test('en el inicio, un fallo en acciones no oculta el de las criptomonedas', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:twelvedata:key', 'mala');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['US:NVDA', 'BTCUSDT'] }));
  });
  await page.route('**/data-api.binance.vision/**', (route) => route.abort());
  await page.route('https://api.twelvedata.com/quote*', (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { status: 'error', code: 401 } }),
  );
  await page.goto('/#/graficas');

  await expect(page.getByRole('alert')).toContainText('NVDA: Clave de Twelve Data no válida');
  await expect(page.getByRole('alert')).toContainText('Sin conexión. Revisa tu red.');
});

test('en el inicio, Toronto se distingue y no se ve el prefijo interno', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { androidBridge: { postMessage() {} } });
    localStorage.setItem('kairos.welcomed', '1');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'CA:FFH', watchlist: ['CA:FFH'] }));
  });
  await page.goto('/#/graficas');

  await expect(page.getByRole('button', { name: /^FFH\.TO/ })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Símbolo' })).toHaveValue('FFH.TO');
});
