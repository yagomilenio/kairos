import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const SETTINGS_KEY = 'kairos:settings';

async function ready(page: Page, mock: { requests: URL[] }) {
  await page.goto('/#/graficas');
  await expect.poll(() => mock.requests.length).toBeGreaterThan(0);
  await expect(page.locator('.status')).toHaveText('en vivo');
}

async function compareWith(page: Page, symbol: string) {
  await page.getByLabel('Comparar con').fill(symbol);
  await page.getByRole('button', { name: 'Comparar', exact: true }).click();
}

const storedCompare = (page: Page) =>
  page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as { compareSymbol?: string | null }).compareSymbol ?? null : null;
  }, SETTINGS_KEY);

// Acotado al grupo del input de comparación: las × de la watchlist también se llaman "Quitar <símbolo>".
const removeCompare = (page: Page) =>
  page.locator('.group', { has: page.getByLabel('Comparar con') }).getByRole('button', { name: /^Quitar / });

const requestedSymbols = (mock: { requests: URL[] }) => mock.requests.map((u) => u.searchParams.get('symbol'));

async function downloadPng(page: Page) {
  await page.locator('summary', { hasText: 'Exportar' }).click();
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'PNG', exact: true }).click(),
  ]);
  return readFile(await dl.path());
}

test('comparar pide el segundo símbolo, lo guarda, sobrevive a la recarga y se puede quitar', async ({ page, mock }) => {
  await ready(page, mock);
  expect(requestedSymbols(mock)).not.toContain('ETHUSDT');

  await compareWith(page, ' ethusdt ');
  await expect(removeCompare(page)).toBeVisible();
  await expect.poll(() => requestedSymbols(mock)).toContain('ETHUSDT');
  await expect.poll(() => storedCompare(page)).toBe('ETHUSDT');

  const before = requestedSymbols(mock).filter((s) => s === 'ETHUSDT').length;
  await page.reload();
  await expect(removeCompare(page)).toBeVisible();
  await expect.poll(() => requestedSymbols(mock).filter((s) => s === 'ETHUSDT').length).toBeGreaterThan(before);

  await removeCompare(page).click();
  await expect(removeCompare(page)).toHaveCount(0);
  await expect.poll(() => storedCompare(page)).toBeNull();
});

test('no se compara un símbolo consigo mismo ni uno inválido', async ({ page, mock }) => {
  await ready(page, mock);

  await compareWith(page, 'BTCUSDT');
  await compareWith(page, 'no valido');
  await page.waitForTimeout(300);

  await expect(removeCompare(page)).toHaveCount(0);
  expect(await storedCompare(page)).toBeNull();
});

test('si el símbolo comparado pasa a ser el principal, la comparación se quita', async ({ page, mock }) => {
  await ready(page, mock);
  await compareWith(page, 'ETHUSDT');
  await expect(removeCompare(page)).toBeVisible();

  await page.getByRole('button', { name: 'ETHUSDT', exact: true }).click();
  await expect(removeCompare(page)).toHaveCount(0);
  await expect.poll(() => storedCompare(page)).toBeNull();
});

test('un fallo al cargar el símbolo comparado se avisa sin tocar el error del principal', async ({ page, mock }) => {
  await page.route(/\/api\/v3\/klines.*symbol=ZZZUSDT/, (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: '{"code":-1121,"msg":"Invalid symbol."}',
    }),
  );
  await ready(page, mock);

  await compareWith(page, 'ZZZUSDT');
  await expect(page.locator('.error')).toContainText('Comparación ZZZUSDT');

  await removeCompare(page).click();
  await expect(page.locator('.error')).toHaveCount(0);
});

test('la línea comparada entra en el PNG exportado', async ({ page, mock }) => {
  await ready(page, mock);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  const plain = await downloadPng(page);

  await compareWith(page, 'ETHUSDT');
  await expect.poll(() => requestedSymbols(mock)).toContain('ETHUSDT');
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  const withCompare = await downloadPng(page);

  expect(withCompare.equals(plain)).toBe(false);
});
