import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });

const points = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('kairos:drawings:BTCUSDT') ?? '[]') as { points: { t: number; p: number }[] }[]).map((d) => d.points));

async function open(page: Page) {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
}

async function canvasBox(page: Page) {
  const canvas = page.locator('.chart .pane:first-child .pane-plot > div > canvas');
  // en móvil las herramientas van debajo del gráfico: al pulsarlas la página baja
  await canvas.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  return box;
}

async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let i = 1; i <= 4; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (dx * i) / 4, y: from.y + (dy * i) / 4 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('con el dedo el punto se fija en la cruz, no donde se toca', async ({ page }) => {
  await open(page);
  const tool = page.getByRole('button', { name: 'Línea H' });
  await tool.click();
  const box = await canvasBox(page);
  await page.touchscreen.tap(box.x + 90, box.y + 90);
  await tool.click();
  const again = await canvasBox(page);
  await page.touchscreen.tap(again.x + 40, again.y + again.height * 0.7);
  await expect.poll(async () => (await points(page)).length).toBe(2);
  const [first, second] = await points(page);
  expect(second[0].p).toBeCloseTo(first[0].p, 6);
});

test('arrastrar mueve la cruz sin fijar y cada toque fija un punto', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Tendencia' }).click();
  const box = await canvasBox(page);
  const from = { x: box.x + 100, y: box.y + 100 };
  await page.touchscreen.tap(from.x, from.y);
  await drag(page, from, 60, 80);
  expect(await points(page)).toHaveLength(0);
  await page.touchscreen.tap(from.x, from.y);
  await expect.poll(async () => (await points(page)).length).toBe(1);
  const [[a, b]] = await points(page);
  expect(b.t).toBeGreaterThan(a.t);
  expect(b.p).toBeLessThan(a.p);
});

test('un dibujo tocado se mueve arrastrando lejos de él y se suelta al tocar fuera', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Línea H' }).click();
  const box = await canvasBox(page);
  const far = { x: box.x + 90, y: box.y + box.height * 0.75 };
  await page.touchscreen.tap(far.x, far.y);
  await expect.poll(async () => (await points(page)).length).toBe(1);
  const price = async () => (await points(page))[0][0].p;
  const created = await price();

  // recién creado todavía no se ha tocado: deslizar lejos no lo mueve
  await drag(page, far, 0, -60);
  expect(await price()).toBe(created);

  // ese deslizamiento desplaza la página: hay que volver a medir
  await canvasBox(page);
  const pane = await page.locator('.chart .pane:first-child .tv-lightweight-charts tr').first().boundingBox();
  if (!pane) throw new Error('zona de velas sin caja');
  await page.touchscreen.tap(pane.x + pane.width / 2, pane.y + pane.height / 2);
  const hint = page.getByText('Arrastra para mover el punto');
  await expect(hint).toBeVisible();
  await drag(page, far, 0, -60);
  await expect.poll(price).toBeGreaterThan(created);

  await page.touchscreen.tap(far.x, far.y);
  await expect(hint).toBeHidden();
});

test('al elegir una herramienta la pantalla sube hasta el gráfico', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Línea H' }).click();
  await expect(page.locator('.chart .pane:first-child .pane-plot > div > canvas')).toBeInViewport({ ratio: 0.9 });
});
