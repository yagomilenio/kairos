import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../src/settings';
import { expect, test } from './fixtures';

const overlay = (page: Page) => page.locator('.chart .pane:first-child .pane-plot > div > canvas');

async function ready(page: Page, mock: { requests: URL[] }) {
  await page.goto('/#/graficas');
  await expect.poll(() => mock.requests.length).toBeGreaterThan(0);
  await expect(page.locator('.status')).toHaveText('en vivo');
}

const exportMenu = (page: Page) => page.locator('summary', { hasText: 'Exportar' });

async function download(page: Page, label: 'CSV' | 'PNG') {
  await exportMenu(page).click();
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), data: await readFile(path) };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

test('exporta las velas a CSV con cabecera, filas ordenadas y nombre esperado', async ({ page, mock }) => {
  await ready(page, mock);
  const { name, data } = await download(page, 'CSV');

  expect(name).toMatch(new RegExp(`^${DEFAULT_SETTINGS.symbol}_${DEFAULT_SETTINGS.interval}_\\d{8}\\.csv$`));
  const lines = data.toString('utf8').trimEnd().split('\n');
  expect(lines[0]).toBe('time,open,high,low,close,volume');
  expect(lines.length - 1).toBeGreaterThanOrEqual(100);

  const times = lines.slice(1).map((l) => Date.parse(l.split(',')[0]));
  expect(times.every((t) => Number.isFinite(t))).toBe(true);
  expect(times.every((t, i) => i === 0 || t > times[i - 1])).toBe(true);
  expect(lines[1].split(',')).toHaveLength(6);
});

test('exporta un PNG válido y los dibujos entran en la imagen', async ({ page, mock }) => {
  await ready(page, mock);
  const plain = await download(page, 'PNG');

  expect(plain.name).toMatch(new RegExp(`^${DEFAULT_SETTINGS.symbol}_${DEFAULT_SETTINGS.interval}_\\d{8}\\.png$`));
  expect([...plain.data.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
  const width = plain.data.readUInt32BE(16);
  const height = plain.data.readUInt32BE(20);
  expect(width).toBeGreaterThan(300);
  expect(height).toBeGreaterThan(300);

  await page.getByRole('button', { name: 'Tendencia' }).click();
  const box = await overlay(page).boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.4);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);
  // Mover el ratón fuera del gráfico evita capturar un repintado a medias.
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);

  const withDrawing = await download(page, 'PNG');
  expect(withDrawing.data.readUInt32BE(16)).toBe(width);
  expect(withDrawing.data.readUInt32BE(20)).toBe(height);
  expect(withDrawing.data.equals(plain.data)).toBe(false);
});

test('el menú de exportar se maneja con el teclado', async ({ page, mock }) => {
  await ready(page, mock);
  const csv = page.getByRole('button', { name: 'CSV', exact: true });
  const trend = page.getByRole('button', { name: 'Tendencia' });
  await expect(csv).toBeHidden();

  // Con una herramienta elegida: Escape en el menú lo cierra sin cambiarla.
  await trend.click();
  await exportMenu(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(csv).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(csv).toBeHidden();
  await expect(exportMenu(page)).toBeFocused();
  await expect(trend).toHaveClass(/\bon\b/);

  // Elegir con Enter descarga, cierra y devuelve el foco.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(dl.suggestedFilename()).toMatch(/\.csv$/);
  await expect(csv).toBeHidden();
  await expect(exportMenu(page)).toBeFocused();

  // Un clic fuera también lo cierra.
  await exportMenu(page).click();
  await expect(csv).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(csv).toBeHidden();
});
