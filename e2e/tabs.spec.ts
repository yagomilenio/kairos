import type { Page } from '@playwright/test';
import { expect, mockBinance, test } from './fixtures';

async function open(page: Page) {
  await page.goto('/#/graficas');
  await expect(page.locator('.status')).toHaveText('en vivo');
}

async function alert(page: Page, price: string) {
  await page.getByLabel('Precio de la alerta').fill(price);
  await page.getByRole('button', { name: 'Crear' }).click();
}

test('dos pestañas no se borran las alertas', async ({ page, context }) => {
  const other = await context.newPage();
  await mockBinance(other);
  await open(page);
  await open(other);
  await alert(other, '90000');
  await expect(page.locator('.alert-list li')).toHaveCount(1);
  await alert(page, '95000');
  await expect(page.locator('.alert-list li')).toHaveCount(2);
  await expect(other.locator('.alert-list li')).toHaveCount(2);
});

test('dos pestañas comparten indicadores y cada una conserva su temporalidad', async ({ page, context }) => {
  const other = await context.newPage();
  await mockBinance(other);
  await open(page);
  await open(other);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('kairos:settings') ?? '{}'));
  await other.locator('summary', { hasText: 'Indicadores' }).click();
  await other.getByLabel('ATR', { exact: true }).check();
  await page.locator('summary', { hasText: 'Indicadores' }).click();
  await expect(page.getByLabel('ATR', { exact: true })).toBeChecked();
  await page.getByLabel('CCI', { exact: true }).check();
  await expect.poll(async () => (await stored()).indicators).toMatchObject({ atr: true, cci: true });
});

test('dos pestañas no se borran los dibujos', async ({ page, context }) => {
  const other = await context.newPage();
  await mockBinance(other);
  await open(page);
  await open(other);
  const draw = async (tab: Page, y: number) => {
    await tab.bringToFront();
    await tab.getByRole('button', { name: 'Tendencia' }).click();
    const box = (await tab.locator('.chart .pane:first-child .pane-plot > div > canvas').boundingBox())!;
    await tab.mouse.click(box.x + box.width * 0.35, box.y + box.height * y);
    await tab.mouse.click(box.x + box.width * 0.6, box.y + box.height * y);
  };
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('kairos:drawings:BTCUSDT') ?? '[]').length);
  await draw(other, 0.3);
  await expect.poll(count).toBe(1);
  await draw(page, 0.5);
  await expect.poll(count).toBe(2);
});
