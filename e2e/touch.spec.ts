import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

test.use({ hasTouch: true });

const KEY = 'kairos:drawings:BTCUSDT';

const price = (page: Page) =>
  page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? '[]') as { points: { p: number }[] }[])[0]?.points[0].p, KEY);

/** Dibuja una línea horizontal con el ratón, la deselecciona y devuelve un punto sobre ella. */
async function drawLine(page: Page) {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
  await page.getByRole('button', { name: 'Línea H' }).click();
  const box = await page.locator('.chart .pane:first-child .pane-plot > div > canvas').boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  const at = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.4 };
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => price(page)).toBeGreaterThan(0);
  await page.mouse.click(at.x - 100, at.y + 80);
  await expect(page.getByRole('button', { name: 'Borrar' })).toBeDisabled();
  return at;
}

/** Arrastre vertical con un dedo: Playwright solo ofrece el toque, el resto va por CDP. */
async function swipe(page: Page, from: { x: number; y: number }, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let i = 1; i <= 3; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y: from.y + (dy * i) / 3 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('un toque cerca de una línea la selecciona', async ({ page }) => {
  const at = await drawLine(page);
  await page.touchscreen.tap(at.x, at.y + 11);
  await expect(page.getByRole('button', { name: 'Borrar' })).toBeEnabled();
});

test('el temblor del dedo no mueve un dibujo, un arrastre sí', async ({ page }) => {
  const at = await drawLine(page);
  const before = await price(page);

  await swipe(page, at, 6);
  await expect(page.getByRole('button', { name: 'Borrar' })).toBeEnabled();
  expect(await price(page)).toBe(before);

  await swipe(page, at, 40);
  await expect.poll(() => price(page)).toBeLessThan(before);
});
