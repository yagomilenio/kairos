import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Literal a propósito: es el contrato con lo que los usuarios ya tienen guardado.
const KEY = 'kairos:alerts:BTCUSDT';

const stored = (page: Page) =>
  page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? '[]') as { dir: string; price: number; firedAt: number | null }[],
    KEY,
  );

async function ready(page: Page, mock: { requests: URL[] }) {
  await page.goto('/');
  await expect.poll(() => mock.requests.length).toBeGreaterThan(0);
  await expect(page.locator('.status')).toHaveText('open');
}

test('las alertas avisan de que solo funcionan con la pestaña abierta', async ({ page, mock }) => {
  await ready(page, mock);
  await expect(page.locator('.alerts-warn')).toContainText('pestaña abierta');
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
  await expect(page.locator('.status')).toHaveText('open');
  await expect(page.locator('.alert-list li')).toHaveCount(1);

  await page.getByRole('button', { name: 'Borrar alerta 90000' }).click();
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
