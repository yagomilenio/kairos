import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

async function ready(page: Page) {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
}

const focusInWatch = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('.watch'));

test('quitar un favorito no pierde el foco', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Quitar ETHUSDT' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Quitar ETHUSDT' })).toHaveCount(0);
  expect(await focusInWatch(page)).toBe(true);
});

test('borrar una alerta no pierde el foco', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Precio de la alerta').fill('90000');
  await page.getByRole('button', { name: 'Crear' }).click();
  await page.getByRole('button', { name: 'Borrar alerta 90.000' }).press('Enter');
  await expect(page.locator('.alert-list li')).toHaveCount(0);
  expect(await focusInWatch(page)).toBe(true);
});

test('«reconectando» tiene contraste suficiente', async ({ page }) => {
    await page.routeWebSocket(/.*/, (ws) => ws.close());
    await page.goto('/#/graficas');
    const status = page.locator('.status.reconnecting');
    await expect(status).toBeVisible();
    const ratio = await status.evaluate((el) => {
      const lum = (css: string) => {
        const [r, g, b] = css.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
          const c = Number(v) / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      let node: Element | null = el;
      while (node && getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)') node = node.parentElement;
      const bg = node ? getComputedStyle(node).backgroundColor : 'rgb(255, 255, 255)';
      const [hi, lo] = [lum(getComputedStyle(el).color), lum(bg)].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test('no guarda un texto en blanco como dibujo', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  page.once('dialog', (d) => d.accept('   '));
  await page.locator('.pane-plot > div > canvas').click({ position: { x: 100, y: 100 } });
  const saved = await page.evaluate(() => localStorage.getItem('kairos:drawings:BTCUSDT') ?? '[]');
  expect(saved).not.toContain('"text"');
});

test('señala un precio de alerta no válido', async ({ page }) => {
  await ready(page);
  const input = page.getByLabel('Precio de la alerta');
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  await input.fill('abc');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await input.fill('90000');
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
});

test('pasar a EUR desde otra pestaña desactiva la herramienta de dibujo', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sembrado')) return;
    sessionStorage.setItem('sembrado', '1');
    localStorage.setItem('kairos:twelvedata:key', 'buena');
    localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'US:AAPL', interval: '1d' }));
  });
  await page.goto('/#/graficas');
  const trend = page.getByRole('button', { name: 'Tendencia', exact: true });
  await trend.click();
  await expect(trend).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('kairos:settings')!);
    localStorage.setItem('kairos:settings', JSON.stringify({ ...s, stockCurrency: 'EUR' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'kairos:settings' }));
  });
  await expect(page.getByLabel('Moneda de la acción')).toHaveValue('EUR');
  await expect(trend).toHaveAttribute('aria-pressed', 'false');
});
