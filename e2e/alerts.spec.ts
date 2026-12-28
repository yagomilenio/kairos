import type { Page } from '@playwright/test';
import { apiReply, expect, test } from './fixtures';

// Literal a propósito: es el contrato con lo que los usuarios ya tienen guardado.
const KEY = 'kairos:alerts:BTCUSDT';

const stored = (page: Page) =>
  page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? '[]') as { dir: string; price: number; firedAt: number | null }[],
    KEY,
  );

async function ready(page: Page, mock: { requests: URL[] }) {
  await page.goto('/#/graficas');
  await expect.poll(() => mock.requests.length).toBeGreaterThan(0);
  await expect(page.locator('.status')).toHaveText('en vivo');
}

test('el diálogo de avisos en el móvil se abre y se cierra', async ({ page, mock }) => {
  await ready(page, mock);
  const soon = page.getByRole('dialog', { name: 'Avisos en el móvil' });
  await expect(soon).toBeHidden();
  await page.getByRole('button', { name: 'Avisos en el móvil' }).click();
  await expect(soon).toBeVisible();
  await soon.getByRole('button', { name: 'Cerrar' }).click();
  await expect(soon).toBeHidden();
});

test('crea una alerta, la persiste, sobrevive a una recarga y se borra', async ({ page, mock }) => {
  await ready(page, mock);
  const input = page.getByLabel('Precio de la alerta');
  // El precio mock ronda los 60.000: este nivel queda muy por encima.
  await input.fill('90000');
  await page.getByRole('button', { name: 'Crear' }).click();

  await expect.poll(async () => (await stored(page)).length).toBe(1);
  const [a] = await stored(page);
  expect(a.dir).toBe('above');
  expect(a.price).toBe(90000);
  expect(a.firedAt).toBeNull();
  await expect(page.locator('.alert-list li')).toHaveCount(1);
  await expect(input).toHaveValue('');

  await page.reload();
  await expect(page.locator('.status')).toHaveText('en vivo');
  await expect(page.locator('.alert-list li')).toHaveCount(1);

  await page.getByRole('button', { name: 'Borrar alerta 90.000' }).click();
  await expect(page.locator('.alert-list li')).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).length).toBe(0);
});

test('rechaza niveles no válidos', async ({ page, mock }) => {
  await ready(page, mock);
  const create = page.getByRole('button', { name: 'Crear' });
  await page.getByLabel('Precio de la alerta').fill('abc');
  await expect(create).toBeDisabled();
  await page.getByLabel('Precio de la alerta').fill('-5');
  await expect(create).toBeDisabled();
  expect(await stored(page)).toHaveLength(0);
});

/** Píxeles del color de alerta (verde #26a69a o rojo #ef5350) en todos los canvas del gráfico. */
const alertPixels = (page: Page) =>
  page.evaluate(() => {
    const near = (d: Uint8ClampedArray, i: number, r: number, g: number, b: number) =>
      d[i + 3] > 0 && Math.abs(d[i] - r) <= 3 && Math.abs(d[i + 1] - g) <= 3 && Math.abs(d[i + 2] - b) <= 3;
    let n = 0;
    for (const cv of Array.from(document.querySelectorAll<HTMLCanvasElement>('.chart canvas'))) {
      const ctx = cv.getContext('2d');
      if (!ctx) continue;
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 0; i < d.length; i += 4) if (near(d, i, 38, 166, 154) || near(d, i, 239, 83, 80)) n++;
    }
    return n;
  });

test('la línea de la alerta sigue dibujada al cambiar el tipo de gráfico', async ({ page, mock }) => {
  await ready(page, mock);
  // El precio mock oscila entre ~57.500 y ~62.500: este nivel cae dentro del rango visible.
  await page.getByLabel('Precio de la alerta').fill('61000');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.locator('.alert-list li')).toHaveCount(1);

  // La línea de la serie de velas tiene que verse antes de cambiar nada.
  await page.getByLabel('Tipo de gráfico').selectOption('line');
  await page.waitForTimeout(400);
  const withAlert = await alertPixels(page);
  expect(withAlert).toBeGreaterThan(50);

  await page.getByRole('button', { name: 'Borrar alerta 61.000' }).click();
  await expect(page.locator('.alert-list li')).toHaveCount(0);
  // Si la línea se hubiera perdido al cambiar de tipo, borrar la alerta no cambiaría nada.
  await expect.poll(() => alertPixels(page)).toBeLessThan(withAlert - 50);
});

test('la ronda de alertas de acciones vuelve a pedir el precio', async ({ page, mock }) => {
  // Lunes, 10:00 en Nueva York: en sesión.
  await page.clock.install({ time: new Date('2026-01-05T15:00:00Z') });
  await page.addInitScript(() => {
    localStorage.setItem('kairos:api:token', 'buena');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['US:AAPL'] }));
    const alert = { id: 'a1', symbol: 'US:AAPL', dir: 'above', price: 200, createdAt: 0, firedAt: null };
    localStorage.setItem('kairos:alerts:US:AAPL', JSON.stringify([alert]));
  });
  let calls = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/v1/quote*', async (route) => {
    const first = ++calls === 1;
    if (first) await held;
    await apiReply(route, { price: first ? 190 : 210, changePercent: 1, time: Date.UTC(2026, 0, 5, 15) });
  });
  await ready(page, mock);
  await expect.poll(() => calls).toBe(1);

  await page.clock.runFor(2000);
  const answered = page.waitForResponse('**/v1/quote*');
  release();
  await (await answered).finished();

  await page.clock.runFor(5 * 60_000);
  await expect(page.getByText('AAPL: el precio ha subido hasta 200', { exact: true })).toBeVisible();
  expect(calls).toBe(2);
});

for (const [name, time, fired] of [
  ['un cierre reciente de Alpha Vantage dispara la alerta', Date.UTC(2026, 0, 5), 1],
  ['un cierre caducado de Alpha Vantage no dispara la alerta', Date.UTC(2025, 11, 1), 0],
] as const) {
  test(name, async ({ page, mock }) => {
    await page.clock.install({ time: new Date('2026-01-05T15:00:00Z') });
    await page.addInitScript(() => {
      localStorage.setItem('kairos:api:token', 'buena');
    localStorage.setItem('kairos:settings', JSON.stringify({ watchlist: ['CA:RY'] }));
      const alert = { id: 'a1', symbol: 'CA:RY', dir: 'above', price: 200, createdAt: 0, firedAt: null };
      localStorage.setItem('kairos:alerts:CA:RY', JSON.stringify([alert]));
    });
    let alphaCalls = 0;
    await page.route('**/v1/quote*', (route) => {
      if (new URL(route.request().url()).searchParams.get('provider') !== 'alphavantage') {
        return apiReply(route, { code: 'not_configured', message: 'Sin clave de EODHD' }, 503);
      }
      alphaCalls++;
      return apiReply(route, { price: 210, changePercent: 1, time });
    });
    await ready(page, mock);
    await expect.poll(() => alphaCalls).toBeGreaterThan(0);
    await page.clock.runFor(2000);
    await expect(page.getByText('el precio ha subido hasta 200')).toHaveCount(fired);
  });
}

test('en móvil, el aviso de una alerta disparada se ve sin desplazarse y se cierra', async ({ page, mock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const alert = { id: 'a1', symbol: 'BTCUSDT', dir: 'above', price: 200, createdAt: Date.now(), firedAt: null };
    localStorage.setItem('kairos:alerts:BTCUSDT', JSON.stringify([alert]));
  });
  await ready(page, mock);
  const notice = page.getByRole('alert').filter({ hasText: 'el precio ha subido hasta 200' });
  await expect(notice).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await notice.getByRole('button', { name: 'Cerrar aviso' }).click();
  await expect(notice).toHaveCount(0);
});

test('antes de crear muestra dirección y distancia, y explica por qué no se puede', async ({ page, mock }) => {
  await ready(page, mock);
  const input = page.getByLabel('Precio de la alerta');
  const create = page.getByRole('button', { name: 'Crear' });
  const hint = page.locator('.alert-hint');

  for (const [text, reason] of [
    ['$60000', 'Quita el símbolo de moneda.'],
    ['60 000', 'Escribe el número sin espacios.'],
    ['60k', 'Escribe la cifra completa, sin k ni M.'],
  ]) {
    await input.fill(text);
    await expect(hint).toHaveText(reason);
    await expect(create).toBeDisabled();
  }

  await input.fill('90000');
  await expect(hint).toHaveText(/^Avisará si sube hasta 90\.000 \(\+\d+,\d+\s?%\)$/);
  // En español la coma es decimal: 60,000 es 60.
  await input.fill('60,000');
  await expect(hint).toHaveText(/^Avisará si baja hasta 60 \(.+%\)$/);

  await input.fill('90000');
  await create.click();
  await expect(page.locator('.alert-checked')).toContainText(/\d{1,2}:\d{2}/);
});
